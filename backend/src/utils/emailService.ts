import nodemailer from 'nodemailer';

interface EmailConfig {
  host: string;
  port: number;
  secure: boolean;
  auth: {
    user: string;
    pass: string;
  };
}

interface EmailOptions {
  to: string;
  subject: string;
  html: string;
}

// Конфигурация транспортера
const createTransporter = () => {
  const config: EmailConfig = {
    host: process.env.SMTP_HOST || 'smtp.beget.com',
    port: parseInt(process.env.SMTP_PORT || '465'),
    secure: true,
    auth: {
      user: process.env.SMTP_USER || 'ibra001@ibrokhim.ru',
      pass: process.env.SMTP_PASS || 'Restart%1996',
    },
  };

  return nodemailer.createTransport(config);
};

// HTML шаблон для кода 2FA
const generate2FAEmailTemplate = (code: string, userName?: string): string => {
  const currentYear = new Date().getFullYear();
  
  return `
<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Код двухфакторной аутентификации</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
        }
        
        .container {
            max-width: 600px;
            margin: 0 auto;
            background-color: #ffffff;
            border-radius: 12px;
            overflow: hidden;
            box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
        }
        
        .header {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            padding: 30px;
            text-align: center;
            color: white;
        }
        
        .header h1 {
            font-size: 28px;
            font-weight: 600;
            margin-bottom: 10px;
        }
        
        .header p {
            font-size: 16px;
            opacity: 0.9;
        }
        
        .content {
            padding: 40px;
            color: #333333;
        }
        
        .greeting {
            font-size: 18px;
            margin-bottom: 20px;
            color: #555555;
        }
        
        .code-container {
            background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%);
            border-radius: 10px;
            padding: 25px;
            text-align: center;
            margin: 30px 0;
            box-shadow: 0 4px 15px rgba(0, 0, 0, 0.1);
        }
        
        .code {
            font-size: 42px;
            font-weight: bold;
            letter-spacing: 8px;
            color: white;
            text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.3);
        }
        
        .instructions {
            background-color: #f8f9fa;
            border-left: 4px solid #667eea;
            padding: 20px;
            border-radius: 4px;
            margin: 25px 0;
        }
        
        .instructions h3 {
            color: #667eea;
            margin-bottom: 10px;
            font-size: 16px;
        }
        
        .instructions ul {
            padding-left: 20px;
        }
        
        .instructions li {
            margin-bottom: 8px;
            line-height: 1.5;
        }
        
        .warning {
            background-color: #fff3cd;
            border: 1px solid #ffeaa7;
            border-radius: 6px;
            padding: 15px;
            margin: 20px 0;
            text-align: center;
        }
        
        .warning strong {
            color: #856404;
        }
        
        .footer {
            background-color: #f8f9fa;
            padding: 20px;
            text-align: center;
            border-top: 1px solid #e9ecef;
            color: #6c757d;
            font-size: 14px;
        }
        
        .footer a {
            color: #667eea;
            text-decoration: none;
        }
        
        .logo {
            font-size: 20px;
            font-weight: bold;
            color: #667eea;
            margin-bottom: 10px;
        }
        
        @media (max-width: 600px) {
            .container {
                margin: 10px;
                border-radius: 8px;
            }
            
            .content {
                padding: 20px;
            }
            
            .code {
                font-size: 32px;
                letter-spacing: 6px;
            }
            
            .header {
                padding: 20px;
            }
            
            .header h1 {
                font-size: 24px;
            }
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🔐 Двухфакторная аутентификация</h1>
            <p>Ваш код безопасности</p>
        </div>
        
        <div class="content">
            <div class="greeting">
                <strong>Здравствуйте${userName ? `, ${userName}` : ''}!</strong>
            </div>
            
            <p>Для завершения входа в вашу учетную запись используйте следующий код подтверждения:</p>
            
            <div class="code-container">
                <div class="code">${code}</div>
            </div>
            
            <p>Этот код будет действителен в течение <strong>10 минут</strong>.</p>
            
            <div class="instructions">
                <h3>📋 Инструкция по использованию:</h3>
                <ul>
                    <li>Скопируйте код выше или запомните его</li>
                    <li>Введите код в поле подтверждения на сайте</li>
                    <li>Нажмите кнопку "Подтвердить"</li>
                </ul>
            </div>
            
            <div class="warning">
                <strong>⚠️ ВАЖНО:</strong> Никому не сообщайте этот код. Если вы не запрашивали вход, проигнорируйте это письмо.
            </div>
        </div>
        
        <div class="footer">
            <div class="logo">YourApp</div>
            <p>Это письмо было отправлено автоматически. Пожалуйста, не отвечайте на него.</p>
            <p>© ${currentYear} YourApp. Все права защищены.</p>
            <p><a href="https://yourapp.com">Перейти на сайт</a> | <a href="https://yourapp.com/support">Поддержка</a></p>
        </div>
    </div>
</body>
</html>
  `;
};

// Основная функция отправки email
export const sendEmail = async (options: EmailOptions): Promise<boolean> => {
  try {
    const transporter = createTransporter();
    
    const mailOptions = {
      from: process.env.SMTP_FROM || `"YourApp" <${process.env.SMTP_USER}>`,
      to: options.to,
      subject: options.subject,
      html: options.html,
    };

    await transporter.sendMail(mailOptions);
    console.log(`✅ Email отправлен на: ${options.to}`);
    return true;
  } catch (error) {
    console.error('❌ Ошибка отправки email:', error);
    return false;
  }
};

// Функция отправки кода 2FA
export const send2FACode = async (email: string, code: string, userName?: string): Promise<boolean> => {
  const subject = '🔐 Ваш код двухфакторной аутентификации';
  const html = generate2FAEmailTemplate(code, userName);
  
  return await sendEmail({
    to: email,
    subject,
    html,
  });
};

export default {
  sendEmail,
  send2FACode,
};