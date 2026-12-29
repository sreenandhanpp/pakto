use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::sync::oneshot;
use uuid::Uuid;

const PROTOCOL_VERSION: u64 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EngineStatusPayload {
    pub state: String, // "starting" | "connected" | "unavailable" | "error"
    pub protocol_version: Option<String>,
    pub engine_version: Option<String>,
    pub message: Option<String>,
}

struct EngineProcess {
    stdin: ChildStdin,
    _child: Child,
}

#[derive(Default)]
struct EngineState {
    process: Mutex<Option<EngineProcess>>,
    pending: Arc<Mutex<HashMap<String, oneshot::Sender<Result<Value, String>>>>>,
    status: Arc<Mutex<EngineStatusPayload>>,
    token_store: Mutex<HashMap<String, String>>,
}

impl EngineState {
    fn new() -> Self {
        Self {
            process: Mutex::new(None),
            pending: Arc::new(Mutex::new(HashMap::new())),
            status: Arc::new(Mutex::new(EngineStatusPayload {
                state: "unavailable".into(),
                protocol_version: None,
                engine_version: None,
                message: Some("Pakto Python engine has not started yet".into()),
            })),
            token_store: Mutex::new(HashMap::new()),
        }
    }
}

fn resolve_engine_root(app: &AppHandle) -> Option<PathBuf> {
    if let Ok(res_dir) = app.path().resource_dir() {
        let bundled = res_dir.join("pakto-engine");
        if bundled.join("engine").join("main.py").exists() {
            return Some(bundled);
        }
        if res_dir.join("engine").join("main.py").exists() {
            return Some(res_dir);
        }
    }
    for candidate in [PathBuf::from("../pakto-engine"), PathBuf::from("pakto-engine")] {
        if candidate.join("engine").join("main.py").exists() {
            return Some(candidate);
        }
    }
    None
}

fn set_status(app: &AppHandle, state: &EngineState, payload: EngineStatusPayload) {
    if let Ok(mut guard) = state.status.lock() {
        *guard = payload.clone();
    }
    let _ = app.emit("pakto://engine-status", payload);
}

fn ensure_engine_started(app: &AppHandle, state: &EngineState) -> Result<(), String> {
    let mut proc_guard = state.process.lock().map_err(|_| "Engine mutex poisoned".to_string())?;
    if proc_guard.is_some() {
        return Ok(());
    }

    let engine_root = resolve_engine_root(app).ok_or_else(|| {
        let err = "ENGINE_UNAVAILABLE: Could not locate pakto-engine/engine/main.py".to_string();
        set_status(
            app,
            state,
            EngineStatusPayload {
                state: "unavailable".into(),
                protocol_version: None,
                engine_version: None,
                message: Some(err.clone()),
            },
        );
        err
    })?;

    set_status(
        app,
        state,
        EngineStatusPayload {
            state: "starting".into(),
            protocol_version: None,
            engine_version: None,
            message: Some("Starting Pakto local engine (Protocol v1)...".into()),
        },
    );

    let mut child = Command::new("python3")
        .arg("-m")
        .arg("engine.main")
        .arg("--stdio")
        .current_dir(&engine_root)
        .env("PYTHONPATH", &engine_root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| {
            let err = format!("ENGINE_STARTUP_FAILED: {e}");
            set_status(
                app,
                state,
                EngineStatusPayload {
                    state: "error".into(),
                    protocol_version: None,
                    engine_version: None,
                    message: Some(err.clone()),
                },
            );
            err
        })?;

    let stdin = child.stdin.take().ok_or("ENGINE_STARTUP_FAILED: missing stdin")?;
    let stdout = child.stdout.take().ok_or("ENGINE_STARTUP_FAILED: missing stdout")?;
    let pending_clone = Arc::clone(&state.pending);
    let app_clone = app.clone();
    let status_arc = Arc::clone(&state.status);

    std::thread::spawn(move || {
        let reader = BufReader::new(stdout);
        for line in reader.lines().flatten() {
            if line.trim().is_empty() {
                continue;
            }
            if let Ok(msg) = serde_json::from_str::<Value>(&line) {
                let kind = msg.get("type").and_then(|v| v.as_str()).unwrap_or("");
                if kind == "event" {
                    let event_name = msg.get("event").and_then(|v| v.as_str()).unwrap_or("");
                    if event_name == "ready" {
                        let data = msg.get("data");
                        let payload = EngineStatusPayload {
                            state: "connected".into(),
                            protocol_version: data
                                .and_then(|d| d.get("protocolVersion"))
                                .map(|v| v.to_string()),
                            engine_version: data
                                .and_then(|d| d.get("engineVersion"))
                                .and_then(|v| v.as_str())
                                .map(String::from),
                            message: Some("Pakto local engine connected (Protocol v1)".into()),
                        };
                        if let Ok(mut st) = status_arc.lock() {
                            *st = payload.clone();
                        }
                        let _ = app_clone.emit("pakto://engine-status", payload);
                    }
                    let _ = app_clone.emit("pakto://engine-event", msg);
                } else if let Some(req_id) = msg.get("requestId").and_then(|v| v.as_str()) {
                    if let Ok(mut map) = pending_clone.lock() {
                        if let Some(tx) = map.remove(req_id) {
                            let status = msg.get("status").and_then(|v| v.as_str()).unwrap_or("error");
                            if status == "success" {
                                let _ = tx.send(Ok(msg.get("data").cloned().unwrap_or(Value::Null)));
                            } else {
                                let err_obj = msg.get("error").cloned().unwrap_or(Value::Null);
                                let code = err_obj.get("code").and_then(|v| v.as_str()).unwrap_or("OPERATION_FAILED");
                                let message = err_obj.get("message").and_then(|v| v.as_str()).unwrap_or("Engine error");
                                let _ = tx.send(Err(format!("{code}: {message}")));
                            }
                        }
                    }
                }
            }
        }
    });

    *proc_guard = Some(EngineProcess {
        stdin,
        _child: child,
    });

    set_status(
        app,
        state,
        EngineStatusPayload {
            state: "connected".into(),
            protocol_version: Some(PROTOCOL_VERSION.to_string()),
            engine_version: Some("0.1.0".into()),
            message: Some("Pakto local engine connected (Protocol v1)".into()),
        },
    );

    Ok(())
}

#[tauri::command]
fn engine_status(state: State<'_, EngineState>) -> EngineStatusPayload {
    state.status.lock().map(|s| s.clone()).unwrap_or(EngineStatusPayload {
        state: "error".into(),
        protocol_version: None,
        engine_version: None,
        message: Some("Failed to read engine status".into()),
    })
}

#[tauri::command]
fn engine_restart(app: AppHandle, state: State<'_, EngineState>) -> Result<EngineStatusPayload, String> {
    if let Ok(mut guard) = state.process.lock() {
        *guard = None;
    }
    ensure_engine_started(&app, &state)?;
    Ok(engine_status(state))
}

#[tauri::command]
async fn engine_invoke(
    app: AppHandle,
    state: State<'_, EngineState>,
    action: String,
    payload: Value,
) -> Result<Value, String> {
    ensure_engine_started(&app, &state)?;
    let request_id = Uuid::new_v4().to_string();
    let (tx, rx) = oneshot::channel();

    {
        let mut pending = state.pending.lock().map_err(|_| "Pending map poisoned".to_string())?;
        pending.insert(request_id.clone(), tx);
    }

    let envelope = json!({
        "protocolVersion": PROTOCOL_VERSION,
        "requestId": request_id,
        "action": action,
        "payload": payload,
    });

    {
        let mut guard = state.process.lock().map_err(|_| "Engine mutex poisoned".to_string())?;
        let proc = guard.as_mut().ok_or("ENGINE_UNAVAILABLE: sidecar is not running")?;
        let line = format!("{}\n", envelope);
        proc.stdin
            .write_all(line.as_bytes())
            .and_then(|_| proc.stdin.flush())
            .map_err(|e| format!("ENGINE_IO_ERROR: {e}"))?;
    }

    rx.await.map_err(|_| "ENGINE_CHANNEL_CLOSED".to_string())?
}

#[tauri::command]
fn engine_cancel(state: State<'_, EngineState>, operation_id: String) -> Result<bool, String> {
    let mut guard = state.process.lock().map_err(|_| "Engine mutex poisoned".to_string())?;
    let proc = guard.as_mut().ok_or("ENGINE_UNAVAILABLE")?;
    let envelope = json!({
        "protocolVersion": PROTOCOL_VERSION,
        "requestId": Uuid::new_v4().to_string(),
        "action": "cancel_operation",
        "payload": { "operationId": operation_id },
    });
    let line = format!("{}\n", envelope);
    proc.stdin
        .write_all(line.as_bytes())
        .and_then(|_| proc.stdin.flush())
        .map_err(|e| format!("ENGINE_IO_ERROR: {e}"))?;
    Ok(true)
}

#[tauri::command]
fn secure_token_set(state: State<'_, EngineState>, key: String, value: String) -> Result<(), String> {
    let mut store = state.token_store.lock().map_err(|_| "Token store poisoned".to_string())?;
    store.insert(key, value);
    Ok(())
}

#[tauri::command]
fn secure_token_get(state: State<'_, EngineState>, key: String) -> Result<Option<String>, String> {
    let store = state.token_store.lock().map_err(|_| "Token store poisoned".to_string())?;
    Ok(store.get(&key).cloned())
}

#[tauri::command]
fn secure_token_delete(state: State<'_, EngineState>, key: String) -> Result<(), String> {
    let mut store = state.token_store.lock().map_err(|_| "Token store poisoned".to_string())?;
    store.remove(&key);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(EngineState::new())
        .setup(|app| {
            let state = app.state::<EngineState>();
            let _ = ensure_engine_started(app.handle(), &state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            engine_status,
            engine_restart,
            engine_invoke,
            engine_cancel,
            secure_token_set,
            secure_token_get,
            secure_token_delete,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
