import { GoogleLogin } from '@react-oauth/google';
import { useAuth } from '../context/AuthContext';
import { Car } from 'lucide-react';

export default function LoginPage() {
    const { login } = useAuth();

    return (
        <div className="min-h-screen flex items-center justify-center bg-background relative overflow-hidden">
            {/* Background decoration */}
            <div className="absolute top-0 left-0 w-full h-full opacity-10 pointer-events-none">
                <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-primary rounded-full blur-[100px]"></div>
                <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-accent rounded-full blur-[100px]"></div>
            </div>

            <div className="bg-surface p-8 rounded-2xl border border-secondary/20 shadow-2xl w-full max-w-md backdrop-blur-sm relative z-10">
                <div className="flex flex-col items-center mb-8">
                    <div className="bg-primary/10 p-4 rounded-full mb-4">
                        <Car size={48} className="text-primary" />
                    </div>
                    <h1 className="text-3xl font-bold bg-gradient-to-r from-primary to-blue-400 bg-clip-text text-transparent">
                        Gestor de Vehículos
                    </h1>
                    <p className="text-secondary mt-2 text-center">
                        Inicia sesión para gestionar tu inventario
                    </p>
                </div>

                <div className="flex justify-center w-full">
                    <GoogleLogin
                        onSuccess={login}
                        onError={() => {
                            console.log('Login Failed');
                        }}
                        theme="filled_black"
                        shape="pill"
                        size="large"
                        width="100%"
                    />
                </div>

                <div className="mt-8 pt-4 border-t border-secondary/10 text-center">
                    <p className="text-xs text-secondary">
                        Sistema de Alta Velocidad &copy; 2026
                    </p>
                </div>
            </div>
        </div>
    );
}
