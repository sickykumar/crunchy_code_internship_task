import { RefreshTokenModel } from './refresh-token.model.js';
import { TokenBlacklistModel } from './token-blacklist.model.js';
import { UserModel } from '../users/user.model.js';

export class AuthRepository {
  async findUserByEmailWithPassword(email) {
    return UserModel.findOne({ email }).select('+passwordHash').exec();
  }

  async findUserById(id) {
    const doc = await UserModel.findById(id).exec();
    return doc ? doc.toJSON() : null;
  }

  async listUsers() {
    const docs = await UserModel.find().sort({ createdAt: -1 }).exec();
    return docs.map((d) => d.toJSON());
  }

  async createUser({ name, email, passwordHash }) {
    const doc = await UserModel.create({
      name,
      email,
      passwordHash,
      role: 'USER',
    });
    return doc.toJSON();
  }

  async updateUserRole(id, role) {
    const doc = await UserModel.findByIdAndUpdate(
      id,
      { $set: { role } },
      { new: true, runValidators: true },
    ).exec();
    return doc ? doc.toJSON() : null;
  }

  async recordFailedLogin(id, failedLoginAttempts, lockUntil) {
    await UserModel.updateOne(
      { _id: id },
      { $set: { failedLoginAttempts, lockUntil } },
    ).exec();
  }

  async resetFailedLogins(id) {
    await UserModel.updateOne(
      { _id: id },
      { $set: { failedLoginAttempts: 0, lockUntil: null } },
    ).exec();
  }

  async saveRefreshToken({ jti, familyId, userId, expiresAt }) {
    await RefreshTokenModel.create({
      jti,
      familyId,
      userId,
      revoked: false,
      expiresAt,
    });
  }

  async findRefreshTokenByJti(jti) {
    return RefreshTokenModel.findOne({ jti }).exec();
  }

  async rotateRefreshToken(oldJti, newTokenData) {
    await RefreshTokenModel.updateOne(
      { jti: oldJti },
      { $set: { revoked: true, replacedByJti: newTokenData.jti } },
    ).exec();
    await this.saveRefreshToken(newTokenData);
  }

  async revokeTokenFamily(familyId) {
    await RefreshTokenModel.updateMany(
      { familyId, revoked: false },
      { $set: { revoked: true } },
    ).exec();
  }

  async blacklistAccessToken({ jti, expiresAt }) {
    await TokenBlacklistModel.updateOne(
      { jti },
      { $setOnInsert: { jti, expiresAt } },
      { upsert: true },
    ).exec();
  }

  async isAccessTokenBlacklisted(jti) {
    const entry = await TokenBlacklistModel.findOne({ jti }).select('_id').exec();
    return Boolean(entry);
  }
}

export const authRepository = new AuthRepository();
