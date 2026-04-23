import { useAuth } from '../hooks/useAuth';

export default function MentorDashboard() {
    const { user, logout } = useAuth();

    return (
        <div className="min-h-screen bg-gray-50 p-8">
            <div className="flex justify-between items-center mb-8">
                <h1 className="text-2xl font-bold">Mentor Dashboard</h1>
                <button onClick={logout} className="text-red-600 font-medium">Logout</button>
            </div>
            <div className="bg-white p-6 rounded-xl shadow-sm">
                <p>Halo Mentor {user?.name}, ini halaman dashboard Anda.</p>
                <p className="text-gray-500 mt-2">Daftar kelas dan project review akan muncul di sini.</p>
            </div>
        </div>
    );
}
