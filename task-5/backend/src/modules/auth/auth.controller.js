import { authService as defaultService } from './auth.service.js';

export const REFRESH_COOKIE_NAME = 'refreshToken';

function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/v1/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

export class AuthController {
  constructor(service = defaultService) {
    this.service = service;
  }

  register = async (req, res) => {
    const { user, accessToken, refreshToken } = await this.service.register(req.body);
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
    res.status(201).json({ data: { user, accessToken } });
  };

  login = async (req, res) => {
    const { user, accessToken, refreshToken } = await this.service.login(req.body);
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
    res.status(200).json({ data: { user, accessToken } });
  };

  refresh = async (req, res) => {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    const { user, accessToken, refreshToken } =
      await this.service.refresh(rawRefreshToken);
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
    res.status(200).json({ data: { user, accessToken } });
  };

  logout = async (req, res) => {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    await this.service.logout({
      rawRefreshToken,
      accessTokenPayload: req.user,
    });
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/api/v1/auth',
    });
    res.status(204).send();
  };

  me = async (req, res) => {
    const user = await this.service.getMe(req.user.id);
    res.status(200).json({ data: user });
  };

  listUsers = async (_req, res) => {
    const users = await this.service.listUsers();
    res.status(200).json({ data: users });
  };

  updateUserRole = async (req, res) => {
    const user = await this.service.updateUserRole(req.params.id, req.body.role);
    res.status(200).json({ data: user });
  };
}

export const authController = new AuthController();
