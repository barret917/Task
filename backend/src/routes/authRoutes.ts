import express from "express";
import {
  register,
  login,
  verify2FA,
  resend2FACode,
  setup2FA,
  enable2FA,
  disable2FA,
  refresh,
  updateUser,
  getUserById,
  getAllUsers,
  deleteUser,
  createUser,
  logout
} from "../controllers/authController";
import { authenticate } from "../middlewares/authMiddleware";

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.post("/refresh", refresh);
router.post("/logout", authenticate, logout);

router.post("/2fa/verify", verify2FA);
router.post("/2fa/resend", resend2FACode);
router.post("/2fa/setup", authenticate, setup2FA);
router.post("/2fa/enable", authenticate, enable2FA);
router.post("/2fa/disable", authenticate, disable2FA);

router.get("/profile", authenticate, (req, res) => {
  const user = (req as any).user;
  res.json({
    success: true,
    user: {
      id: user?.id,
      firstName: user?.firstName,
      lastName: user?.lastName,
      patronymic: user?.patronymic,
      email: user?.email,
      phoneNumber: user?.phoneNumber,
      role: user?.role,
      status: user?.status,
      lastActivity: user?.lastActivity,
      createdAt: user?.createdAt,
      updatedAt: user?.updatedAt
    }
  });
});

router.put("/profile", authenticate, updateUser);

router.get("/users", authenticate, getAllUsers);
router.get("/users/:id", authenticate, getUserById);
router.post("/users", authenticate, createUser);
router.delete("/users/:id", authenticate, deleteUser);

export default router;