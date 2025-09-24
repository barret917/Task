import jwt from "jsonwebtoken"

export const generateTokens = (payload: any) => {
  const accessToken = jwt.sign(payload, process.env.JWT_SECRET!, {
    expiresIn: '15m',
  });
  const refreshToken = jwt.sign(
    { 
      id: payload.id,
      is2FAAuthenticated: payload.is2FAAuthenticated || false,
      is2FAEnabled: payload.is2FAEnabled || false
    }, 
    process.env.JWT_REFRESH_SECRET!, 
    {
      expiresIn: '7d',
    }
  );

  return { accessToken, refreshToken };
};