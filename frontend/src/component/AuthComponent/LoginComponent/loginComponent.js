import styles from './login.module.scss';
import { useState, useCallback, useEffect, useRef } from 'react';
import fotoGif from '../img/font.gif';
import { Link, useNavigate } from 'react-router-dom';
import { FaEye, FaEyeSlash } from 'react-icons/fa';
import { useAuth } from '../../../useContext/AuthContext';

const LoginComponent = () => {
    const navigate = useNavigate();
    const { login: authLogin, verify2FA, resend2FACode, isLoading, requires2FA: contextRequires2FA, tempToken: contextTempToken } = useAuth();

    const [formData, setFormData] = useState({
        login: '',
        password: ''
    });
    const [twoFACode, setTwoFACode] = useState(['', '', '', '', '', '']);
    const [loginType, setLoginType] = useState('email');
    const [errors, setErrors] = useState({
        login: '',
        password: ''
    });
    const [twoFAError, setTwoFAError] = useState('');
    const [touched, setTouched] = useState({
        login: false,
        password: false
    });
    const [showPassword, setShowPassword] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [authError, setAuthError] = useState('');
    const [localRequires2FA, setLocalRequires2FA] = useState(false);
    const [localTempToken, setLocalTempToken] = useState(null);
    const [isResending, setIsResending] = useState(false);

    // Используем ref для отслеживания предыдущего значения из контекста
    const prevContextRequires2FA = useRef(contextRequires2FA);

    useEffect(() => {
        console.log('Контекст requires2FA изменился:', contextRequires2FA);
        console.log('Предыдущее значение:', prevContextRequires2FA.current);
        
        // Если контекст изменился с false на true, обновляем локальное состояние
        if (contextRequires2FA && !prevContextRequires2FA.current) {
            console.log('Обновляем локальное состояние 2FA');
            setLocalRequires2FA(true);
            setLocalTempToken(contextTempToken);
        }
        
        // Обновляем ref текущим значением
        prevContextRequires2FA.current = contextRequires2FA;
    }, [contextRequires2FA, contextTempToken]);

    const handlePhoneChange = useCallback((value) => {
        let cleaned = value.replace(/[^\d+]/g, '');

        if (!cleaned.startsWith('+7')) {
            cleaned = '+7' + cleaned.replace(/^\+/, '');
        }

        if (cleaned.length > 12) {
            cleaned = cleaned.substring(0, 12);
        }

        return cleaned;
    }, []);

    const formatPhoneDisplay = useCallback((phone) => {
        if (!phone) return '+7';
        const digits = phone.replace(/\D/g, '').substring(1);

        if (digits.length === 0) return '+7';
        if (digits.length <= 3) return `+7 (${digits}`;
        if (digits.length <= 6) return `+7 (${digits.substring(0, 3)}) ${digits.substring(3)}`;
        if (digits.length <= 8) return `+7 (${digits.substring(0, 3)}) ${digits.substring(3, 6)}-${digits.substring(6)}`;
        return `+7 (${digits.substring(0, 3)}) ${digits.substring(3, 6)}-${digits.substring(6, 8)}-${digits.substring(8, 10)}`;
    }, []);

    useEffect(() => {
        const isPhone = /^\+?[0-9\s\-()]+$/.test(formData.login);
        setLoginType(isPhone ? 'phone' : 'email');
    }, [formData.login]);

    const validate = useCallback(() => {
        const newErrors = {
            login: '',
            password: ''
        };

        if (!formData.login.trim()) {
            newErrors.login = loginType === 'email'
                ? 'Почта обязательна'
                : 'Телефон обязателен';
        } else if (loginType === 'email' && !/\S+@\S+\.\S+/.test(formData.login)) {
            newErrors.login = 'Некорректный формат почты';
        } else if (loginType === 'phone' && !/^\+7\d{10}$/.test(formData.login)) {
            newErrors.login = 'Некорректный формат телефона (требуется +7XXXXXXXXXX)';
        }

        if (!formData.password) {
            newErrors.password = 'Пароль обязателен';
        } else if (formData.password.length < 6) {
            newErrors.password = 'Пароль должен быть не менее 6 символов';
        }

        setErrors(newErrors);
        return Object.keys(newErrors).every(key => !newErrors[key]);
    }, [formData.login, formData.password, loginType]);

    const validate2FACode = useCallback(() => {
        const code = twoFACode.join('');
        if (code.length !== 6) {
            setTwoFAError('Введите полный код из 6 цифр');
            return false;
        }
        if (!/^\d{6}$/.test(code)) {
            setTwoFAError('Код должен содержать только цифры');
            return false;
        }
        setTwoFAError('');
        return true;
    }, [twoFACode]);

    const handleChange = useCallback((e) => {
        const { name, value } = e.target;

        if (name === 'login' && loginType === 'phone') {
            const formattedPhone = handlePhoneChange(value);
            setFormData(prev => ({
                ...prev,
                [name]: formattedPhone
            }));
        } else {
            setFormData(prev => ({
                ...prev,
                [name]: value
            }));
        }

        setAuthError('');

        if (touched[name]) {
            validate();
        }
    }, [touched, validate, loginType, handlePhoneChange]);

    const handle2FACodeChange = useCallback((index, value) => {
        if (!/^\d?$/.test(value)) return;

        const newCode = [...twoFACode];
        newCode[index] = value;
        setTwoFACode(newCode);

        if (twoFAError) {
            setTwoFAError('');
        }

        if (value && index < 5) {
            const nextInput = document.getElementById(`2fa-${index + 1}`);
            if (nextInput) nextInput.focus();
        }

        if (newCode.every(char => char !== '')) {
            const fullCode = newCode.join('');
            validate2FACode(fullCode);
        }
    }, [twoFACode, twoFAError, validate2FACode]);

    const handle2FAKeyDown = useCallback((index, e) => {
        if (e.key === 'Backspace' && !twoFACode[index] && index > 0) {
            const prevInput = document.getElementById(`2fa-${index - 1}`);
            if (prevInput) prevInput.focus();
        }
    }, [twoFACode]);

    const handleBlur = useCallback((e) => {
        const { name } = e.target;
        setTouched(prev => ({
            ...prev,
            [name]: true
        }));
        validate();
    }, [validate]);

    const handleLoginSubmit = useCallback(async (e) => {
        e.preventDefault();
        setTouched({
            login: true,
            password: true
        });
        setAuthError('');

        if (!validate()) return;

        setIsSubmitting(true);
        try {
            const credentials = {
                [loginType === 'email' ? 'email' : 'phoneNumber']: 
                    loginType === 'phone' ? formData.login.replace(/\D/g, '') : formData.login,
                password: formData.password
            };

            console.log('Отправка credentials:', credentials);

            const response = await authLogin(credentials);

            console.log('Ответ от authLogin:', response);

            // Убираем локальную установку состояния, полагаемся на контекст
            if (response && response.requires2FA) {
                console.log('2FA требуется, ждем обновления контекста');
                // Состояние будет установлено через useEffect при изменении контекста
            } else if (response && response.success) {
                navigate('/');
            } else {
                setAuthError(response?.message || 'Ошибка авторизации');
            }
        } catch (error) {
            console.error('Ошибка авторизации:', error);
            
            if (error.response?.data) {
                const errorData = error.response.data;
                setAuthError(
                    errorData.message ||
                    errorData.error ||
                    errorData.non_field_errors?.[0] ||
                    'Неверные учетные данные. Пожалуйста, попробуйте снова.'
                );
            } else if (error.message === 'Invalid token') {
                setAuthError('Сессия истекла. Пожалуйста, войдите снова.');
            } else if (error.message === 'Unauthorized') {
                setAuthError('Неверные учетные данные');
            } else {
                setAuthError('Ошибка соединения с сервером. Попробуйте позже.');
            }
        } finally {
            setIsSubmitting(false);
        }
    }, [formData, loginType, validate, navigate, authLogin]);

    const handle2FASubmit = useCallback(async (e) => {
        e.preventDefault();
        
        const code = twoFACode.join('');
        if (!validate2FACode(code)) return;

        setIsSubmitting(true);
        try {
            const response = await verify2FA(code, localTempToken || contextTempToken);

            if (response && response.success) {
                setLocalRequires2FA(false);
                setLocalTempToken(null);
                navigate('/');
            } else {
                setTwoFAError(response?.message || 'Неверный код подтверждения');
            }
        } catch (error) {
            console.error('Ошибка проверки 2FA:', error);
            setTwoFAError('Ошибка проверки кода. Попробуйте снова.');
        } finally {
            setIsSubmitting(false);
        }
    }, [twoFACode, validate2FACode, verify2FA, navigate, localTempToken, contextTempToken]);

    const handleResendCode = useCallback(async () => {
        setIsResending(true);
        try {
            const response = await resend2FACode(localTempToken || contextTempToken);
            if (response && response.success) {
                setTwoFAError('');
            } else {
                setTwoFAError(response?.message || 'Ошибка отправки кода');
            }
        } catch (error) {
            console.error('Ошибка повторной отправки кода:', error);
            setTwoFAError('Ошибка отправки кода. Попробуйте снова.');
        } finally {
            setIsResending(false);
        }
    }, [resend2FACode, localTempToken, contextTempToken]);

    const togglePasswordVisibility = () => {
        setShowPassword(!showPassword);
    };

    const getInputClass = (fieldName) => {
        return `${styles.input} ${touched[fieldName] && errors[fieldName]
            ? styles.errorInput
            : touched[fieldName]
                ? styles.validInput
                : ''
            }`;
    };

    const getDisplayValue = () => {
        return loginType === 'phone'
            ? formatPhoneDisplay(formData.login)
            : formData.login;
    };

    const handleBackToLogin = () => {
        setLocalRequires2FA(false);
        setLocalTempToken(null);
        setTwoFACode(['', '', '', '', '', '']);
        setTwoFAError('');
        setAuthError('');
    };

    // Используем либо состояние из контекста, либо локальное состояние
    const shouldShow2FA = localRequires2FA || contextRequires2FA;

    console.log('Рендер компонента:', {
        shouldShow2FA,
        localRequires2FA,
        contextRequires2FA,
        localTempToken,
        contextTempToken
    });

    if (shouldShow2FA) {
        return (
            <div className={styles.containerLogin}>
                <img className={styles.backgroundImage} src={fotoGif} alt='Фон авторизации' />

                <div className={styles.loginCard}>
                    <h2 className={styles.title}>Двухфакторная аутентификация</h2>
                    <form onSubmit={handle2FASubmit} className={styles.form}>
                        <div className={styles.twoFAMessage}>
                            <p>Код подтверждения отправлен на вашу почту</p>
                            <p>Введите 6-значный код для завершения входа</p>
                        </div>

                        <div className={styles.twoFACodeContainer}>
                            {twoFACode.map((digit, index) => (
                                <input
                                    key={index}
                                    id={`2fa-${index}`}
                                    type="text"
                                    maxLength="1"
                                    className={`${styles.twoFAInput} ${twoFAError ? styles.errorInput : ''}`}
                                    value={digit}
                                    onChange={(e) => handle2FACodeChange(index, e.target.value)}
                                    onKeyDown={(e) => handle2FAKeyDown(index, e)}
                                    onFocus={(e) => e.target.select()}
                                    autoFocus={index === 0}
                                />
                            ))}
                        </div>

                        {twoFAError && (
                            <div className={styles.authError}>
                                {twoFAError}
                            </div>
                        )}

                        <div className={styles.twoFAActions}>
                            <button
                                type="button"
                                className={styles.resendButton}
                                onClick={handleResendCode}
                                disabled={isResending}
                            >
                                {isResending ? 'Отправка...' : 'Отправить код повторно'}
                            </button>
                            
                            <button
                                type="button"
                                className={styles.backButton}
                                onClick={handleBackToLogin}
                            >
                                Назад к входу
                            </button>
                        </div>

                        <button
                            type="submit"
                            className={styles.submitButton}
                            disabled={isSubmitting || isLoading || twoFACode.some(digit => digit === '')}
                        >
                            {isSubmitting ? 'Проверка...' : 'Подтвердить'}
                        </button>
                    </form>
                </div>
            </div>
        );
    }

    return (
        <div className={styles.containerLogin}>
            <img className={styles.backgroundImage} src={fotoGif} alt='Фон авторизации' />

            <div className={styles.loginCard}>
                <h2 className={styles.title}>Авторизация</h2>
                <form onSubmit={handleLoginSubmit} className={styles.form}>
                    <div className={styles.formGroup}>
                        <label htmlFor="login" className={styles.label}>
                            {loginType === 'email' ? 'Почта' : 'Телефон'}
                        </label>
                        <input
                            type={loginType === 'email' ? 'email' : 'tel'}
                            id="login"
                            name="login"
                            className={getInputClass('login')}
                            value={getDisplayValue()}
                            onChange={handleChange}
                            onBlur={handleBlur}
                            placeholder={
                                loginType === 'email'
                                    ? 'example@mail.com'
                                    : '+7 (999) 123-45-67'
                            }
                        />
                        {touched.login && errors.login && (
                            <span className={styles.errorText}>{errors.login}</span>
                        )}
                    </div>

                    <div className={styles.formGroup}>
                        <label htmlFor="password" className={styles.label}>Пароль</label>
                        <div className={styles.passwordInputContainer}>
                            <input
                                type={showPassword ? "text" : "password"}
                                id="password"
                                name="password"
                                className={getInputClass('password')}
                                value={formData.password}
                                onChange={handleChange}
                                onBlur={handleBlur}
                                placeholder="Не менее 6 символов"
                            />
                            <button
                                type="button"
                                className={styles.passwordToggle}
                                onClick={togglePasswordVisibility}
                                aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"}
                            >
                                {showPassword ? <FaEyeSlash /> : <FaEye />}
                            </button>
                        </div>
                        {touched.password && errors.password && (
                            <span className={styles.errorText}>{errors.password}</span>
                        )}
                    </div>

                    {authError && (
                        <div className={styles.authError}>
                            {authError}
                        </div>
                    )}

                    <div className={styles.infoAuth}>
                        <p className={styles.infoAuth_text}>Еще нет аккаунта?</p>
                        <Link to='/register' className={styles.registerLink}>Зарегистрируйтесь</Link>
                    </div>

                    <button
                        type="submit"
                        className={styles.submitButton}
                        disabled={
                            (Object.values(errors).some(Boolean) ||
                                isSubmitting ||
                                isLoading
                            )}
                    >
                        {isSubmitting ? 'Вход...' : 'Войти'}
                    </button>
                </form>
            </div>
        </div>
    );
};

export default LoginComponent;