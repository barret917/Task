import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { User } from "../models/User";

interface DecodedToken {
  id: number;
  is2FAAuthenticated?: boolean;
}

const authMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    
    if (!token) {
      res.status(401).json({ message: "Не авторизован" });
      return;
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET!) as DecodedToken;
    
    const user = await User.findByPk(decoded.id);
    
    if (!user) {
      res.status(401).json({ message: "Пользователь не найден" });
      return;
    }

    if (user.is2FAEnabled && !decoded.is2FAAuthenticated) {
      res.status(403).json({ 
        message: "Требуется двухфакторная аутентификация",
        requires2FA: true
      });
      return;
    }

    (req as any).user = user;
    
    console.log('Authorization header:', req.headers.authorization);
    console.log('Token после split:', token);
    console.log('Decoded:', decoded);
    console.log('User 2FA status:', user.is2FAEnabled);
    
    next();
  } catch (e) {
    console.error('Auth middleware error:', e);
    res.status(401).json({ message: "Не авторизован" });
  }
};

export default authMiddleware;