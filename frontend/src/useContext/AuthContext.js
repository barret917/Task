import { createContext, useContext, useState, useEffect } from 'react';
import { api } from '../api/api';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
    const [token, setToken] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [user, setUser] = useState(null);
    const [requires2FA, setRequires2FA] = useState(false);
    const [tempToken, setTempToken] = useState(null);

    useEffect(() => {
        const savedToken = localStorage.getItem('token');
        
        if (savedToken && savedToken !== 'null' && savedToken !== 'undefined') {
            setToken(savedToken);
            setIsAuthenticated(true);
            loadUserData();
        } else {
            setIsLoading(false);
        }
    }, [loadUserData]);

    const loadUserData = async () => {
        try {
            const response = await api.users.getMe();
            if (response.success) {
                setUser(response.user);
                // Проверяем, включена ли 2FA у пользователя
                if (response.user?.is2FAEnabled) {
                    setRequires2FA(true);
                }
            }
        } catch (error) {
            console.error('Ошибка загрузки данных пользователя:', error);
            if (error.response?.status === 401) {
                logout();
            }
        } finally {
            setIsLoading(false);
        }
    };

    const login = async (credentials) => {
        try {
            setIsLoading(true);
            const response = await api.users.login(credentials);
            
            if (response.success) {
                if (response.requires2FA) {
                    setRequires2FA(true);
                    setTempToken(response.tempToken);
                    return {
                        success: true,
                        requires2FA: true,
                        tempToken: response.tempToken,
                        message: response.message || 'Требуется двухфакторная аутентификация'
                    };
                } else {
                    const newToken = response.accessToken;
                    if (newToken) {
                        localStorage.setItem('token', newToken);
                        localStorage.setItem('refreshToken', response.refreshToken);
                        setToken(newToken);
                        setIsAuthenticated(true);
                        setUser(response.user);
                        setRequires2FA(false);
                        setTempToken(null);
                    }
                    return {
                        success: true,
                        requires2FA: false,
                        user: response.user
                    };
                }
            } else {
                return {
                    success: false,
                    message: response.message || 'Ошибка входа'
                };
            }
        } catch (error) {
            console.error('Ошибка входа:', error);
            return {
                success: false,
                message: error.response?.data?.message || 'Ошибка входа'
            };
        } finally {
            setIsLoading(false);
        }
    };

    const verify2FA = async (code, token) => {
        try {
            const response = await api.users.verify2FA({
                code,
                tempToken: token || tempToken
            });
            
            if (response.success) {
                const newToken = response.accessToken;
                if (newToken) {
                    localStorage.setItem('token', newToken);
                    localStorage.setItem('refreshToken', response.refreshToken);
                    setToken(newToken);
                    setIsAuthenticated(true);
                    setUser(response.user);
                    setRequires2FA(false);
                    setTempToken(null);
                }
                return {
                    success: true,
                    user: response.user
                };
            } else {
                return {
                    success: false,
                    message: response.message || 'Ошибка проверки кода'
                };
            }
        } catch (error) {
            console.error('Ошибка проверки 2FA:', error);
            return {
                success: false,
                message: error.response?.data?.message || 'Ошибка проверки кода'
            };
        } finally {
            setIsLoading(false);
        }
    };

    const resend2FACode = async () => {
        try {
            const response = await api.users.resend2FACode({ tempToken });
            return {
                success: response.success,
                message: response.message
            };
        } catch (error) {
            console.error('Ошибка повторной отправки кода:', error);
            return {
                success: false,
                message: error.response?.data?.message || 'Ошибка отправки кода'
            };
        }
    };

    const register = async (userData) => {
        try {
            setIsLoading(true);
            const response = await api.users.register(userData);
            
            if (response.success) {
                return {
                    success: true,
                    message: response.message || 'Регистрация прошла успешно'
                };
            } else {
                return {
                    success: false,
                    message: response.message || 'Ошибка регистрации'
                };
            }
        } catch (error) {
            console.error('Ошибка регистрации:', error);
            return {
                success: false,
                message: error.response?.data?.message || 'Ошибка регистрации'
            };
        } finally {
            setIsLoading(false);
        }
    };

    const logout = async () => {
        try {
            if (isAuthenticated) {
                await api.users.logout();
            }
        } catch (error) {
            console.error('Ошибка выхода:', error);
        } finally {
            localStorage.removeItem('token');
            localStorage.removeItem('refreshToken');
            setToken(null);
            setIsAuthenticated(false);
            setUser(null);
            setRequires2FA(false);
            setTempToken(null);
        }
    };

    const updateProfile = async (userData) => {
        try {
            const response = await api.users.updateMe(userData);
            if (response.success) {
                setUser(response.user);
                return {
                    success: true,
                    user: response.user
                };
            }
        } catch (error) {
            console.error('Ошибка обновления профиля:', error);
            return {
                success: false,
                message: error.response?.data?.message || 'Ошибка обновления профиля'
            };
        }
    };

    const refreshToken = async () => {
        try {
            const refreshToken = localStorage.getItem('refreshToken');
            if (!refreshToken) {
                throw new Error('No refresh token');
            }

            const response = await api.users.refreshToken({ refreshToken });
            if (response.success) {
                const newToken = response.accessToken;
                localStorage.setItem('token', newToken);
                localStorage.setItem('refreshToken', response.refreshToken);
                setToken(newToken);
                return true;
            }
        } catch (error) {
            console.error('Ошибка обновления токена:', error);
            logout();
            return false;
        }
    };

    const setup2FA = async () => {
        try {
            const response = await api.users.setup2FA();
            return {
                success: true,
                data: response
            };
        } catch (error) {
            console.error('Ошибка настройки 2FA:', error);
            return {
                success: false,
                message: error.response?.data?.message || 'Ошибка настройки 2FA'
            };
        }
    };

    const enable2FA = async (code) => {
        try {
            const response = await api.users.enable2FA({ code });
            if (response.success) {
                setUser(prev => ({ ...prev, is2FAEnabled: true }));
                return {
                    success: true,
                    backupCodes: response.backupCodes
                };
            }
        } catch (error) {
            console.error('Ошибка включения 2FA:', error);
            return {
                success: false,
                message: error.response?.data?.message || 'Ошибка включения 2FA'
            };
        }
    };

    const disable2FA = async () => {
        try {
            const response = await api.users.disable2FA();
            if (response.success) {
                setUser(prev => ({ ...prev, is2FAEnabled: false }));
                return { success: true };
            }
        } catch (error) {
            console.error('Ошибка отключения 2FA:', error);
            return {
                success: false,
                message: error.response?.data?.message || 'Ошибка отключения 2FA'
            };
        }
    };

    return (
        <AuthContext.Provider value={{ 
            token, 
            user,
            login, 
            logout, 
            register,
            isLoading,
            isAuthenticated,
            updateProfile,
            refreshToken,
            requires2FA,
            tempToken,
            verify2FA,
            resend2FACode,
            setup2FA,
            enable2FA,
            disable2FA
        }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};