import React from 'react';
import { AlertTriangle, RefreshCcw } from 'lucide-react';

class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null, errorInfo: null };
    }

    static getDerivedStateFromError(error) {
        // Update state so the next render will show the fallback UI.
        return { hasError: true, error };
    }

    componentDidCatch(error, errorInfo) {
        // You can also log the error to an error reporting service
        console.error("Uncaught error:", error, errorInfo);
        this.setState({ errorInfo });
    }

    handleReload = () => {
        window.location.reload();
    };

    render() {
        if (this.state.hasError) {
            return (
                <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl shadow-xl p-8 max-w-md w-full text-center border border-red-100">
                        <div className="w-20 h-20 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-6 text-red-500">
                            <AlertTriangle size={40} />
                        </div>
                        <h2 className="text-2xl font-bold text-gray-800 mb-2">Terjadi Kesalahan Kecil</h2>
                        <p className="text-gray-500 mb-8 leading-relaxed">
                            Maaf, sistem mengalami gangguan teknis sementara. Data Anda tetap aman. Silakan coba muat ulang halaman.
                        </p>

                        <div className="bg-gray-50 p-4 rounded-xl text-left mb-8 overflow-auto max-h-32 text-xs text-gray-500 font-mono border border-gray-100">
                            {this.state.error && this.state.error.toString()}
                        </div>

                        <button
                            onClick={this.handleReload}
                            className="w-full py-3.5 bg-[#652f8e] text-white rounded-xl font-bold hover:bg-[#502570] transition-colors flex items-center justify-center gap-2 shadow-lg shadow-purple-900/20"
                        >
                            <RefreshCcw size={18} />
                            Muat Ulang Halaman
                        </button>
                    </div>
                </div>
            );
        }

        return this.props.children;
    }
}

export default ErrorBoundary;
