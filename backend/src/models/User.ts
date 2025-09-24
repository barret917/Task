import { Model, DataTypes, Optional, Sequelize } from "sequelize";
import bcrypt from "bcryptjs";
import speakeasy from "speakeasy";
import QRCode from "qrcode";

interface UserAttributes {
  id: number;
  firstName: string;
  lastName: string;
  patronymic: string;
  password: string;
  email: string;
  role: "user" | "admin";
  phoneNumber: string;
  is2FAEnabled: boolean;
  twoFASecret: string | null;
  twoFABackupCodes: string[];
}

interface UserCreationAttributes
  extends Optional<UserAttributes, "id" | "role" | "phoneNumber" | "is2FAEnabled" | "twoFASecret" | "twoFABackupCodes"> {}

class User
  extends Model<UserAttributes, UserCreationAttributes>
  implements UserAttributes
{
  public id!: number;
  public firstName!: string;
  public lastName!: string;
  public patronymic!: string;
  public password!: string;
  public email!: string;
  public role!: "user" | "admin";
  public phoneNumber!: string;
  public is2FAEnabled!: boolean;
  public twoFASecret!: string | null;
  public twoFABackupCodes!: string[];

  public async comparePassword(password: string): Promise<boolean> {
    if (!password || !this.password) {
      console.log("No password provided or user password is empty");
      return false;
    }
    try {
      const result = await bcrypt.compare(password, this.password);
      return result;
    } catch (error) {
      console.error("Password comparison error:", error);
      return false;
    }
  }

  // Генерация секрета и QR-кода для 2FA
  public async generate2FASecret(): Promise<{ secret: string; qrCodeUrl: string }> {
    const secret = speakeasy.generateSecret({
      name: `Your App (${this.email})`,
      issuer: "Your App Name",
      length: 20 // Длина секрета
    });

    const qrCodeUrl = await QRCode.toDataURL(secret.otpauth_url!);
    
    return {
      secret: secret.base32!,
      qrCodeUrl
    };
  }

  public verify2FAToken(token: string): boolean {
    if (!/^\d{6}$/.test(token)) {
      return false;
    }

    if (!this.twoFASecret) {
      throw new Error("2FA is not configured for this user");
    }

    return speakeasy.totp.verify({
      secret: this.twoFASecret,
      encoding: 'base32',
      token: token,
      window: 1,
      digits: 6
    });
  }

  public generateBackupCodes(): string[] {
    const codes: string[] = [];
    const backupCodes: string[] = [];

    for (let i = 0; i < 6; i++) {
      const code = this.generateRandomCode(8);
      codes.push(code);
      backupCodes.push(bcrypt.hashSync(code, 10));
    }

    this.twoFABackupCodes = backupCodes;
    return codes;
  }

  private generateRandomCode(length: number): string {
    let code = '';
    for (let i = 0; i < length; i++) {
      code += Math.floor(Math.random() * 10);
    }
    return code;
  }

  public verifyBackupCode(backupCode: string): boolean {
    if (!/^\d+$/.test(backupCode)) {
      return false;
    }

    if (!this.twoFABackupCodes || this.twoFABackupCodes.length === 0) {
      return false;
    }

    const index = this.twoFABackupCodes.findIndex(code => 
      bcrypt.compareSync(backupCode, code)
    );

    if (index !== -1) {
      this.twoFABackupCodes.splice(index, 1);
      return true;
    }

    return false;
  }

  public async enable2FA(secret: string, verificationToken: string): Promise<boolean> {
    if (!/^\d{6}$/.test(verificationToken)) {
      return false;
    }

    const isValid = speakeasy.totp.verify({
      secret: secret,
      encoding: 'base32',
      token: verificationToken,
      digits: 6
    });

    if (!isValid) {
      return false;
    }

    this.twoFASecret = secret;
    this.is2FAEnabled = true;
    this.generateBackupCodes();

    await this.save();
    return true;
  }

  public async disable2FA(): Promise<void> {
    this.is2FAEnabled = false;
    this.twoFASecret = null;
    this.twoFABackupCodes = [];
    await this.save();
  }

  static validatePhoneNumber(phone: string): boolean {
    const cleaned = phone.replace(/\D/g, '');
    return /^([78]\d{10}|\d{10})$/.test(cleaned);
  }

  static normalizePhoneNumber(phone: string): string {
    if (!phone) return phone;
    
    const cleaned = phone.replace(/\D/g, '');
    
    if (cleaned.length === 11 && (cleaned.startsWith('7') || cleaned.startsWith('8'))) {
      return `7${cleaned.substring(1)}`;
    }
    
    if (cleaned.length === 10) {
      return cleaned;
    }
    
    throw new Error("Invalid phone number format");
  }

  static async hashPassword(user: User) {
    if (user.changed("password")) {
      if (user.password.startsWith("$2a$")) {
        return;
      }

      try {
        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(user.password, salt);
      } catch (error) {
        console.error("Password hashing error:", error);
        throw error;
      }
    }
  }
}

const initializeUserModel = (sequelize: Sequelize) => {
  User.init(
    {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      firstName: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: {
          notEmpty: true,
        },
      },
      lastName: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: {
          notEmpty: true,
        },
      },
      patronymic: {
        type: DataTypes.STRING,
        allowNull: true,
        validate: {
          notEmpty: true,
        },
      },
      password: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: {
          len: [6, 100],
        },
      },
      email: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
        validate: {
          isEmail: true,
        },
      },
      role: {
        type: DataTypes.ENUM("user", "admin"),
        allowNull: false,
        defaultValue: "user",
      },
      phoneNumber: {
        type: DataTypes.STRING,
        allowNull: true,
        validate: {
          isPhoneNumber(value: string) {
            if (value && !User.validatePhoneNumber(value)) {
              throw new Error(
                "Номер телефона должен быть в формате 7XXXXXXXXXX или XXXXXXXXXX (10 цифр)"
              );
            }
          },
        },
        field: "phone_number",
      },
      is2FAEnabled: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        field: "is_2fa_enabled",
      },
      twoFASecret: {
        type: DataTypes.STRING,
        allowNull: true,
        field: "two_fa_secret",
      },
      twoFABackupCodes: {
        type: DataTypes.ARRAY(DataTypes.STRING),
        allowNull: false,
        defaultValue: [],
        field: "two_fa_backup_codes",
      }
    },
    {
      sequelize,
      modelName: "User",
      tableName: "users",
      timestamps: true,
      hooks: {
        beforeCreate: async (user) => {
          await User.hashPassword(user);
          if (!user.role) user.role = "user";
          if (user.phoneNumber) {
            user.phoneNumber = User.normalizePhoneNumber(user.phoneNumber);
          }
          if (user.is2FAEnabled === undefined) {
            user.is2FAEnabled = false;
          }
          if (user.twoFABackupCodes === undefined) {
            user.twoFABackupCodes = [];
          }
        },
        beforeUpdate: async (user) => {
          await User.hashPassword(user);
          if (user.changed("phoneNumber") && user.phoneNumber) {
            user.phoneNumber = User.normalizePhoneNumber(user.phoneNumber);
          }
        },
      },
    }
  );

  return User;
};

export { initializeUserModel, User };