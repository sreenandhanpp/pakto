"""Authenticated AES-256-GCM backup archive encryption using PBKDF2-HMAC-SHA256."""

from __future__ import annotations

import os
from pathlib import Path

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

MAGIC_HEADER = b"PKTOENC1"
SALT_LEN = 16
NONCE_LEN = 12
PBKDF2_ITERATIONS = 200_000


def _derive_key(passphrase: str, salt: bytes) -> bytes:
    if not passphrase:
        raise ValueError("Encryption passphrase must not be empty")
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        iterations=PBKDF2_ITERATIONS,
    )
    return kdf.derive(passphrase.encode("utf-8"))


def encrypt_bytes(plaintext: bytes, passphrase: str) -> bytes:
    salt = os.urandom(SALT_LEN)
    nonce = os.urandom(NONCE_LEN)
    key = _derive_key(passphrase, salt)
    aesgcm = AESGCM(key)
    ciphertext = aesgcm.encrypt(nonce, plaintext, MAGIC_HEADER)
    return MAGIC_HEADER + salt + nonce + ciphertext


def decrypt_bytes(blob: bytes, passphrase: str) -> bytes:
    header_len = len(MAGIC_HEADER)
    if len(blob) < header_len + SALT_LEN + NONCE_LEN or not blob.startswith(MAGIC_HEADER):
        raise ValueError("Invalid or corrupted Pakto encrypted archive header")
    salt = blob[header_len : header_len + SALT_LEN]
    nonce = blob[header_len + SALT_LEN : header_len + SALT_LEN + NONCE_LEN]
    ciphertext = blob[header_len + SALT_LEN + NONCE_LEN :]
    key = _derive_key(passphrase, salt)
    aesgcm = AESGCM(key)
    return aesgcm.decrypt(nonce, ciphertext, MAGIC_HEADER)


def encrypt_file(source: Path, destination: Path, passphrase: str) -> Path:
    destination.parent.mkdir(parents=True, exist_ok=True)
    encrypted = encrypt_bytes(source.read_bytes(), passphrase)
    destination.write_bytes(encrypted)
    os.chmod(destination, 0o600)
    return destination


def decrypt_file(source: Path, destination: Path, passphrase: str) -> Path:
    destination.parent.mkdir(parents=True, exist_ok=True)
    plaintext = decrypt_bytes(source.read_bytes(), passphrase)
    destination.write_bytes(plaintext)
    os.chmod(destination, 0o600)
    return destination
