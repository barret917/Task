import jwt from "jsonwebtoken";
import { Request, Response } from "express";
import { body, validationResult } from "express-validator";
import { User } from "../models/User";
import { generateTokens } from "../utils/token";
import { send2FACode } from "../utils/emailService";

const generate6DigitCode = (): string => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

const temp2FACodes = new Map<string, { code: string; expiresAt: Date; userId: number }>();

const registrationValidation = [
  body("email").isEmail().normalizeEmail().withMessage("Некорректный email"),
  body("password")
    .isLength({ min: 6 })
    .withMessage("Пароль должен содержать минимум 6 символов"),
  body("firstName").notEmpty().trim().withMessage("Имя обязательно"),
  body("lastName").notEmpty().trim().withMessage("Фамилия обязательна"),
  body("phoneNumber")
    .optional()
    .isLength({ min: 10 })
    .withMessage("Номер телефона должен содержать минимум 10 символов"),
];

const loginValidation = [
  body("email").isEmail().normalizeEmail().withMessage("Некорректный email"),
  body("password").notEmpty().withMessage("Пароль обязателен"),
];

const twoFAValidation = [
  body("code").isLength({ min: 6, max: 6 }).isNumeric().withMessage("Код должен состоять из 6 цифр")
];

const updateValidation = [
  body("firstName").optional().isString().trim().withMessage("Имя должно быть строкой"),
  body("lastName").optional().isString().trim().withMessage("Фамилия должна быть строкой"),
  body("email").optional().isEmail().withMessage("Некорректный email"),
  body("phoneNumber")
    .optional()
    .isLength({ min: 10 })
    .withMessage("Номер телефона должен содержать минимум 10 символов"),
];

const handleValidationErrors = (req: Request, res: Response) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: "Ошибка валидации",
      errors: errors.array(),
    });
  }
  return null;
};

const getSafeUserData = (user: User) => {
  const userData = user.toJSON();
  const { password, twoFASecret, twoFABackupCodes, ...safeUserData } = userData;
  return safeUserData;
};

const generateTokensWith2FA = (user: User, is2FAAuthenticated: boolean = false) => {
  const payload = {
    id: user.id,
    role: user.role,
    email: user.email,
    phoneNumber: user.phoneNumber,
    is2FAAuthenticated: is2FAAuthenticated,
    is2FAEnabled: user.is2FAEnabled
  };

  return generateTokens(payload);
};

const send2FACodeToEmail = async (email: string, code: string): Promise<boolean> => {
  return await send2FACode(email, code);
};

export const register = [
  ...registrationValidation,
  async (req: Request, res: Response) => {
    const validationError = handleValidationErrors(req, res);
    if (validationError) return validationError;

    const { firstName, lastName, patronymic, email, password, phoneNumber } = req.body;

    try {
      const existingUser = await User.findOne({ where: { email } });
      if (existingUser) {
        return res.status(400).json({
          success: false,
          message: "Пользователь с этим email уже зарегистрирован",
        });
      }

      const user = await User.create({
        firstName,
        lastName,
        patronymic: patronymic || null,
        email,
        password,
        phoneNumber: phoneNumber || null,
        role: "user",
        is2FAEnabled: false,
        twoFASecret: null,
        twoFABackupCodes: []
      });

      const { accessToken, refreshToken } = generateTokensWith2FA(user, true);

      return res.status(201).json({
        success: true,
        message: "Пользователь успешно зарегистрирован",
        accessToken,
        refreshToken,
        user: getSafeUserData(user),
      });
    } catch (error: any) {
      console.error("Ошибка при регистрации:", error);
      return res.status(500).json({
        success: false,
        message: "Ошибка при регистрации",
        error: process.env.NODE_ENV === "development" ? error.message : undefined,
      });
    }
  },
];

export const login = [
  ...loginValidation,
  async (req: Request, res: Response) => {
    const validationError = handleValidationErrors(req, res);
    if (validationError) return validationError;

    const { email, password } = req.body;

    try {
      const user = await User.findOne({
        where: { email },
        attributes: { include: ["password", "is2FAEnabled"] },
      });

      if (!user) {
        return res.status(401).json({
          success: false,
          message: "Неверный email или пароль",
        });
      }

      const isMatch = await user.comparePassword(password);
      if (!isMatch) {
        return res.status(401).json({
          success: false,
          message: "Неверный email или пароль",
        });
      }

      if (user.is2FAEnabled) {
        const code = generate6DigitCode();
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

        temp2FACodes.set(user.email, { code, expiresAt, userId: user.id });

        await send2FACodeToEmail(user.email, code);

        const tempToken = jwt.sign(
          { 
            id: user.id, 
            email: user.email,
            is2FAPending: true 
          },
          process.env.JWT_SECRET!,
          { expiresIn: '15m' }
        );

        return res.json({
          success: true,
          message: "Код двухфакторной аутентификации отправлен на ваш email",
          requires2FA: true,
          tempToken,
        });
      }

      const { accessToken, refreshToken } = generateTokensWith2FA(user, true);

      res.json({
        success: true,
        accessToken,
        refreshToken,
        user: getSafeUserData(user),
      });
    } catch (error: any) {
      console.error("Ошибка при входе:", error);
      res.status(500).json({
        success: false,
        message: "Внутренняя ошибка сервера",
        error: process.env.NODE_ENV === "development" ? error.message : undefined,
      });
    }
  },
];

export const verify2FA = [
  ...twoFAValidation,
  async (req: Request, res: Response) => {
    const validationError = handleValidationErrors(req, res);
    if (validationError) return validationError;

    const { code, tempToken } = req.body;

    try {
      if (!tempToken) {
        return res.status(400).json({
          success: false,
          message: "Отсутствует временный токен",
        });
      }

      const decoded = jwt.verify(tempToken, process.env.JWT_SECRET!) as any;
      const user = await User.findByPk(decoded.id);

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "Пользователь не найден",
        });
      }

      const tempCodeData = temp2FACodes.get(user.email);
      
      if (!tempCodeData) {
        return res.status(400).json({
          success: false,
          message: "Код не найден или истек. Запросите новый код.",
        });
      }

      if (new Date() > tempCodeData.expiresAt) {
        temp2FACodes.delete(user.email);
        return res.status(400).json({
          success: false,
          message: "Код истек. Запросите новый код.",
        });
      }

      if (tempCodeData.code !== code) {
        return res.status(400).json({
          success: false,
          message: "Неверный код",
        });
      }

      temp2FACodes.delete(user.email);

      const { accessToken, refreshToken } = generateTokensWith2FA(user, true);

      res.json({
        success: true,
        message: "Двухфакторная аутентификация успешно пройдена",
        accessToken,
        refreshToken,
        user: getSafeUserData(user),
      });
    } catch (error: any) {
      console.error("Ошибка при проверке 2FA:", error);
      res.status(500).json({
        success: false,
        message: "Ошибка при проверке кода",
        error: process.env.NODE_ENV === "development" ? error.message : undefined,
      });
    }
  },
];

export const resend2FACode = async (req: Request, res: Response) => {
  const { tempToken } = req.body;

  try {
    if (!tempToken) {
      return res.status(400).json({
        success: false,
        message: "Отсутствует временный токен",
      });
    }

    const decoded = jwt.verify(tempToken, process.env.JWT_SECRET!) as any;
    const user = await User.findByPk(decoded.id);

    if (!user || !user.is2FAEnabled) {
      return res.status(400).json({
        success: false,
        message: "2FA не включена для этого пользователя",
      });
    }

    const code = generate6DigitCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    temp2FACodes.set(user.email, { code, expiresAt, userId: user.id });
    await send2FACodeToEmail(user.email, code);

    res.json({
      success: true,
      message: "Новый код отправлен на ваш email",
    });
  } catch (error: any) {
    console.error("Ошибка при повторной отправке кода:", error);
    res.status(500).json({
      success: false,
      message: "Ошибка при отправке кода",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

export const setup2FA = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.id;
    const user = await User.findByPk(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Пользователь не найден",
      });
    }

    if (user.is2FAEnabled) {
      return res.status(400).json({
        success: false,
        message: "2FA уже включена",
      });
    }

    const { secret, qrCodeUrl } = await user.generate2FASecret();

    user.twoFASecret = secret;
    await user.save();

    res.json({
      success: true,
      qrCode: qrCodeUrl,
      secret: secret,
    });
  } catch (error: any) {
    console.error("Ошибка при настройке 2FA:", error);
    res.status(500).json({
      success: false,
      message: "Ошибка при настройке 2FA",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

export const enable2FA = [
  ...twoFAValidation,
  async (req: Request, res: Response) => {
    const validationError = handleValidationErrors(req, res);
    if (validationError) return validationError;

    try {
      const userId = (req as any).user?.id;
      const { code } = req.body;

      const user = await User.findByPk(userId);
      if (!user) {
        return res.status(404).json({
          success: false,
          message: "Пользователь не найден",
        });
      }

      if (!user.twoFASecret) {
        return res.status(400).json({
          success: false,
          message: "Сначала настройте 2FA",
        });
      }

      const isEnabled = await user.enable2FA(user.twoFASecret, code);
      if (!isEnabled) {
        return res.status(400).json({
          success: false,
          message: "Неверный код",
        });
      }

      const backupCodes = user.generateBackupCodes();
      await user.save();

      res.json({
        success: true,
        message: "2FA успешно включена",
        backupCodes,
      });
    } catch (error: any) {
      console.error("Ошибка при включении 2FA:", error);
      res.status(500).json({
        success: false,
        message: "Ошибка при включении 2FA",
        error: process.env.NODE_ENV === "development" ? error.message : undefined,
      });
    }
  },
];

export const disable2FA = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.id;
    const user = await User.findByPk(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Пользователь не найден",
      });
    }

    if (!user.is2FAEnabled) {
      return res.status(400).json({
        success: false,
        message: "2FA не включена",
      });
    }

    await user.disable2FA();

    res.json({
      success: true,
      message: "2FA успешно отключена",
    });
  } catch (error: any) {
    console.error("Ошибка при отключении 2FA:", error);
    res.status(500).json({
      success: false,
      message: "Ошибка при отключении 2FA",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

export const refresh = async (req: Request, res: Response) => {
  const { refreshToken } = req.body;

  if (!refreshToken) {
    return res.status(401).json({ 
      success: false,
      message: "Нет refresh токена" 
    });
  }

  try {
    const decoded = jwt.verify(
      refreshToken,
      process.env.JWT_REFRESH_SECRET || "refresh_secret_key"
    ) as any;

    const user = await User.findByPk(decoded.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Пользователь не найден",
      });
    }

    const { accessToken, refreshToken: newRefreshToken } = generateTokensWith2FA(
      user, 
      decoded.is2FAAuthenticated || false
    );

    res.json({
      success: true,
      accessToken,
      refreshToken: newRefreshToken,
    });
  } catch (error) {
    res.status(403).json({
      success: false,
      message: "Невалидный или истёкший refresh токен",
    });
  }
};

export const updateUser = [
  ...updateValidation,
  async (req: Request, res: Response) => {
    const validationError = handleValidationErrors(req, res);
    if (validationError) return validationError;

    try {
      const userId = (req as any).user?.id;

      if (!userId) {
        return res.status(401).json({
          success: false,
          message: "Не авторизован",
        });
      }

      const user = await User.findByPk(userId);
      if (!user) {
        return res.status(404).json({
          success: false,
          message: "Пользователь не найден",
        });
      }

      const { firstName, lastName, patronymic, email, phoneNumber } = req.body;
      
      if (email && email !== user.email) {
        const existingUser = await User.findOne({ where: { email } });
        if (existingUser) {
          return res.status(400).json({
            success: false,
            message: "Пользователь с этим email уже существует",
          });
        }
      }

      if (firstName !== undefined) user.firstName = firstName;
      if (lastName !== undefined) user.lastName = lastName;
      if (patronymic !== undefined) user.patronymic = patronymic;
      if (email !== undefined) user.email = email;
      if (phoneNumber !== undefined) user.phoneNumber = phoneNumber;

      await user.save();

      res.json({
        success: true,
        message: "Профиль обновлен",
        user: getSafeUserData(user),
      });
    } catch (error: any) {
      console.error("Ошибка при обновлении профиля:", error);
      res.status(500).json({
        success: false,
        message: "Ошибка сервера",
        error: process.env.NODE_ENV === "development" ? error.message : undefined,
      });
    }
  },
];

export const getUserById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const user = await User.findByPk(id, {
      attributes: { exclude: ["password", "twoFASecret", "twoFABackupCodes"] },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Пользователь не найден",
      });
    }

    res.json({
      success: true,
      user: getSafeUserData(user),
    });
  } catch (error: any) {
    console.error("Ошибка при получении пользователя:", error);
    res.status(500).json({
      success: false,
      message: "Ошибка сервера",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

export const getAllUsers = async (req: Request, res: Response) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 10;
    const offset = (page - 1) * limit;

    const { count, rows: users } = await User.findAndCountAll({
      attributes: { exclude: ["password", "twoFASecret", "twoFABackupCodes"] },
      limit,
      offset,
      order: [["createdAt", "DESC"]],
    });

    res.json({
      success: true,
      users,
      pagination: {
        page,
        limit,
        total: count,
        pages: Math.ceil(count / limit),
      },
    });
  } catch (error: any) {
    console.error("Ошибка при получении пользователей:", error);
    res.status(500).json({
      success: false,
      message: "Ошибка сервера",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

export const deleteUser = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const currentUserId = (req as any).user?.id;

    if (parseInt(id) === currentUserId) {
      return res.status(400).json({
        success: false,
        message: "Нельзя удалить собственный аккаунт",
      });
    }

    const user = await User.findByPk(id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Пользователь не найден",
      });
    }

    await user.destroy();

    res.json({
      success: true,
      message: "Пользователь успешно удален",
    });
  } catch (error: any) {
    console.error("Ошибка при удалении пользователя:", error);
    res.status(500).json({
      success: false,
      message: "Ошибка сервера",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

export const logout = async (req: Request, res: Response) => {
  try {
    res.json({
      success: true,
      message: "Успешный выход из системы"
    });
  } catch (error: any) {
    console.error("Ошибка при выходе:", error);
    res.status(500).json({
      success: false,
      message: "Внутренняя ошибка сервера",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

export const createUser = [
  ...registrationValidation,
  async (req: Request, res: Response) => {
    const validationError = handleValidationErrors(req, res);
    if (validationError) return validationError;

    const { firstName, lastName, patronymic, email, password, phoneNumber, role } = req.body;

    try {
      const existingUser = await User.findOne({ where: { email } });
      if (existingUser) {
        return res.status(400).json({
          success: false,
          message: "Пользователь с этим email уже существует",
        });
      }

      const user = await User.create({
        firstName,
        lastName,
        patronymic: patronymic || null,
        email,
        password,
        phoneNumber: phoneNumber || null,
        role: role || "user",
        is2FAEnabled: false,
        twoFASecret: null,
        twoFABackupCodes: []
      });

      res.status(201).json({
        success: true,
        message: "Пользователь успешно создан",
        user: getSafeUserData(user),
      });
    } catch (error: any) {
      console.error("Ошибка при создании пользователя:", error);
      res.status(500).json({
        success: false,
        message: "Ошибка при создании пользователя",
        error: process.env.NODE_ENV === "development" ? error.message : undefined,
      });
    }
  },
];