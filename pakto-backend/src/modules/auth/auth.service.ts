import bcrypt from 'bcryptjs';
import { env } from '../../config/env.js';
import { signAccessToken } from '../../middleware/auth.js';
import { Errors } from '../../utils/errors.js';
import { generateOpaqueToken, generateVerificationCode, sha256Hex } from '../../utils/security.js';
import { UserModel, type IUser } from '../users/user.model.js';
import { SessionModel } from './session.model.js';

function sanitizeUser(user: IUser) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    avatar: user.avatar ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

async function issueSessionTokens(user: IUser, deviceId?: string) {
  const refreshToken = generateOpaqueToken(48);
  const refreshTokenHash = sha256Hex(refreshToken);
  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

  const session = await SessionModel.create({
    userId: user._id,
    deviceId,
    refreshTokenHash,
    expiresAt,
  });

  const accessToken = signAccessToken({
    userId: String(user._id),
    email: user.email,
    sessionId: String(session._id),
    deviceId,
  });

  return {
    accessToken,
    refreshToken,
    expiresAt,
    user: sanitizeUser(user),
  };
}

export const authService = {
  async register(input: { name: string; email: string; password: string; deviceId?: string }) {
    const email = input.email.toLowerCase();
    const existing = await UserModel.findOne({ email });
    if (existing) {
      throw Errors.conflict('An account with this email already exists');
    }
    const passwordHash = await bcrypt.hash(input.password, 12);
    const code = generateVerificationCode();

    const user = await UserModel.create({
      name: input.name,
      email,
      passwordHash,
      emailVerified: false,
      verificationCodeHash: sha256Hex(code),
      verificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    const tokens = await issueSessionTokens(user, input.deviceId);
    return {
      ...tokens,
      emailVerificationRequired: true,
    };
  },

  async login(input: { email: string; password: string; deviceId?: string }) {
    const user = await UserModel.findOne({ email: input.email.toLowerCase() });
    if (!user) {
      throw Errors.unauthorized('Invalid email or password');
    }
    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw Errors.unauthorized('Invalid email or password');
    }
    return issueSessionTokens(user, input.deviceId);
  },

  async refresh(refreshToken: string) {
    const hash = sha256Hex(refreshToken);
    const session = await SessionModel.findOne({
      refreshTokenHash: hash,
      revokedAt: { $exists: false },
      expiresAt: { $gt: new Date() },
    });
    if (!session) {
      throw Errors.unauthorized('Refresh token invalid or expired');
    }
    const user = await UserModel.findById(session.userId);
    if (!user) {
      throw Errors.unauthorized('Account no longer exists');
    }
    // Rotate: revoke old session and issue a brand new session + token pair
    session.revokedAt = new Date();
    await session.save();
    return issueSessionTokens(user, session.deviceId);
  },

  async logout(sessionId: string) {
    await SessionModel.findByIdAndUpdate(sessionId, { revokedAt: new Date() });
    return { loggedOut: true };
  },

  async me(userId: string) {
    const user = await UserModel.findById(userId);
    if (!user) throw Errors.notFound('User not found');
    return sanitizeUser(user);
  },

  async forgotPassword(emailInput: string) {
    const user = await UserModel.findOne({ email: emailInput.toLowerCase() });
    if (user) {
      const token = generateOpaqueToken(24);
      user.resetTokenHash = sha256Hex(token);
      user.resetTokenExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await user.save();
      // In production, dispatch token through configured SMTP/transactional email provider.
    }
    return { sent: true };
  },

  async resetPassword(input: { email: string; token: string; newPassword: string }) {
    const user = await UserModel.findOne({ email: input.email.toLowerCase() }).select(
      '+resetTokenHash +resetTokenExpiresAt'
    );
    if (
      !user ||
      !user.resetTokenHash ||
      !user.resetTokenExpiresAt ||
      user.resetTokenExpiresAt < new Date() ||
      user.resetTokenHash !== sha256Hex(input.token)
    ) {
      throw Errors.badRequest('Invalid or expired password reset token');
    }
    user.passwordHash = await bcrypt.hash(input.newPassword, 12);
    user.resetTokenHash = undefined;
    user.resetTokenExpiresAt = undefined;
    await user.save();
    // Revoke all active sessions on password reset
    await SessionModel.updateMany({ userId: user._id, revokedAt: { $exists: false } }, { revokedAt: new Date() });
    return { reset: true };
  },

  async verifyEmail(input: { email: string; code: string }) {
    const user = await UserModel.findOne({ email: input.email.toLowerCase() }).select(
      '+verificationCodeHash +verificationExpiresAt'
    );
    if (
      !user ||
      !user.verificationCodeHash ||
      !user.verificationExpiresAt ||
      user.verificationExpiresAt < new Date() ||
      user.verificationCodeHash !== sha256Hex(input.code)
    ) {
      throw Errors.badRequest('Invalid or expired verification code');
    }
    user.emailVerified = true;
    user.verificationCodeHash = undefined;
    user.verificationExpiresAt = undefined;
    await user.save();
    return { verified: true, user: sanitizeUser(user) };
  },
};
