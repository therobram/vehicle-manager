import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
    LayoutDashboard,
    Upload,
    Mail,
    LogOut,
    Search,
    FileSpreadsheet,
    Trash2,
    Filter,
    ChevronLeft,
    ChevronRight
} from 'lucide-react';
import axios from 'axios';
import { toast } from 'sonner';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs) {
    return twMerge(clsx(inputs));
}

export default function DashboardPage() {
    const { user, logout, token } = useAuth();
    const [vehicles, setVehicles] = useState([]);
    const [loading, setLoading] = useState(false);
    const [stats, setStats] = useState({ total: 0 });

    // Filters state
    const [filters, setFilters] = useState({
        dateStart: '',
        dateEnd: '',
        marca: '',
        nave: '',
        q: ''
    });

    const [uniqueMarcas, setUniqueMarcas] = useState([]);
    const [uniqueNaves, setUniqueNaves] = useState([]);

    const [viewMode, setViewMode] = useState('consolidated'); // 'consolidated' | 'detailed'
    const [activeGroup, setActiveGroup] = useState(null);

    // Calculate Consolidated Data
    const consolidatedGroups = vehicles.reduce((acc, v) => {
        const date = v.createdAt ? v.createdAt.split('T')[0] : 'Sin Fecha';
        const marca = v.marca || 'Sin Marca';
        const nave = v.nave || 'Sin Nave';
        const key = `${date}|${marca}|${nave}`;

        if (!acc[key]) {
            acc[key] = { id: key, date, marca, nave, count: 0, vehicles: [] };
        }
        acc[key].count++;
        acc[key].vehicles.push(v);
        return acc;
    }, {});

    const consolidatedList = Object.values(consolidatedGroups).sort((a, b) => b.date.localeCompare(a.date));

    // Handle Drill Down
    const handleViewDetail = (group) => {
        setFilters({
            ...filters,
            dateStart: '', // Ignorar fecha
            dateEnd: '',   // Ignorar fecha
            marca: group.marca,
            nave: group.nave
        });
        setViewMode('detailed');
    };

    const handleEmailGroup = (group) => {
        setFilters({
            ...filters,
            dateStart: '', // Ignorar fecha
            dateEnd: '',   // Ignorar fecha
            marca: group.marca,
            nave: group.nave
        });
        setEmailModalOpen(true);
    };

    const [sidebarOpen, setSidebarOpen] = useState(true);

    // Initial Load & Polling for stats
    useEffect(() => {
        fetchVehicles();
        fetchStats();
    }, []);

    // Update unique options whenever vehicles list changes (or we could fetch unique lists from backend)
    // For now, client-side deriving is fine for small datasets
    useEffect(() => {
        if (vehicles.length > 0) {
            // Extract unique Marcas
            const marcas = [...new Set(vehicles.map(v => v.marca).filter(Boolean))].sort();
            setUniqueMarcas(marcas);

            // Extract unique Naves
            const naves = [...new Set(vehicles.map(v => v.nave).filter(Boolean))].sort();
            setUniqueNaves(naves);
        }
    }, [vehicles]); // Be careful not to cause loops if we update filtered list. 
    // Actually, for dropdowns, we usually want ALL available options, not just filtered ones.
    // Better approach: Fetch ALL vehicles once (or limit 1000) and do client filtering?
    // User asked for "Select" filters.
    // Let's stick to server filtering but maybe we need a way to get "all options".
    // Hack: The first load gets everything (filters empty). We can save "allOptions" then.

    const [allOptions, setAllOptions] = useState({ marcas: [], naves: [] });
    const [isFirstLoad, setIsFirstLoad] = useState(true);

    // Debounced search effect
    useEffect(() => {
        const timer = setTimeout(() => {
            if (!isFirstLoad) fetchVehicles();
        }, 500);
        return () => clearTimeout(timer);
    }, [filters]);

    const fetchVehicles = async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            // Ensure dates are string empty if null
            if (filters.dateStart) params.append('startDate', filters.dateStart);
            if (filters.dateEnd) params.append('endDate', filters.dateEnd);
            if (filters.marca) params.append('marca', filters.marca);
            if (filters.nave) params.append('nave', filters.nave);
            if (filters.q) params.append('q', filters.q);

            // Use the improved list endpoint
            const res = await axios.get(`/api/vehicles?${params.toString()}`, {
                headers: { Authorization: `Bearer ${token}` }
            });

            const loadedVehicles = res.data.vehicles || [];
            setVehicles(loadedVehicles);

            // On first load, save all unique values for the dropdowns
            if (isFirstLoad && loadedVehicles.length > 0) {
                const marcas = [...new Set(loadedVehicles.map(v => v.marca).filter(Boolean))].sort();
                const naves = [...new Set(loadedVehicles.map(v => v.nave).filter(Boolean))].sort();
                setAllOptions({ marcas, naves });
                setIsFirstLoad(false);
            }

        } catch (error) {
            console.error("Error fetching vehicles", error);
        } finally {
            setLoading(false);
        }
    };

    const fetchStats = async () => {
        try {
            const res = await axios.get('/api/stats', {
                headers: { Authorization: `Bearer ${token}` }
            });
            setStats(res.data);
        } catch (error) {
            console.error(error);
        }
    };

    const handleUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('file', file);

        try {
            setLoading(true);
            const res = await axios.post('/api/upload-excel', formData, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'multipart/form-data'
                }
            });
            toast.success('Carga exitosa: ' + res.data.count + ' vehículos importados');
            setFilters({
                dateStart: '',
                dateEnd: '',
                marca: '',
                nave: '',
                q: ''
            });
            setIsFirstLoad(true); // Trigger re-calc of dropdowns
            fetchVehicles();
            fetchStats();
        } catch (error) {
            console.error(error);
            toast.error('Error en carga: ' + (error.response?.data?.error || error.message));
        } finally {
            setLoading(false);
            e.target.value = ''; // reset input
        }
    };

    const handleExport = async () => {
        try {
            const params = new URLSearchParams();
            if (filters.dateStart) params.append('startDate', filters.dateStart);
            if (filters.dateEnd) params.append('endDate', filters.dateEnd);
            if (filters.marca) params.append('marca', filters.marca);
            if (filters.nave) params.append('nave', filters.nave);
            if (filters.q) params.append('q', filters.q);

            const res = await axios.get(`/api/export-excel?${params.toString()}`, {
                headers: { Authorization: `Bearer ${token}` },
                responseType: 'blob'
            });
            const url = window.URL.createObjectURL(new Blob([res.data]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', `vehiculos_${new Date().toISOString().split('T')[0]}.xlsx`);
            document.body.appendChild(link);
            link.click();
            toast.success('Archivo descargado correctamente');
        } catch (error) {
            toast.error('Error exportando archivo');
        }
    };

    const handleDeleteAll = async () => {
        if (!confirm("¿SEGURO? Se eliminaran TODOS los registros permantentemente.")) return;
        try {
            await axios.delete('/api/vehicles/all', {
                headers: { Authorization: `Bearer ${token}` }
            });
            fetchVehicles();
            fetchStats();
            setAllOptions({ marcas: [], naves: [] });
            toast.success('Base de datos limpiada correctamente');
        } catch (error) {
            toast.error('Error eliminando registros: ' + (error.response?.data?.error || error.message));
        }
    };

    const [editingVehicle, setEditingVehicle] = useState(null);
    const [editComment, setEditComment] = useState('');

    const handleEdit = (vehicle) => {
        setEditingVehicle(vehicle);
        setEditComment(vehicle.comentario || '');
    };

    const [emailModalOpen, setEmailModalOpen] = useState(false);
    const [emailTo, setEmailTo] = useState('');
    const [sendingEmail, setSendingEmail] = useState(false);

    const handleSendEmail = async () => {
        if (!emailTo) return toast.error('Ingresa un correo válido');

        try {
            setSendingEmail(true);
            const params = new URLSearchParams();
            if (filters.dateStart) params.append('startDate', filters.dateStart);
            if (filters.dateEnd) params.append('endDate', filters.dateEnd);
            if (filters.marca) params.append('marca', filters.marca);
            if (filters.nave) params.append('nave', filters.nave);
            if (filters.q) params.append('q', filters.q);

            await axios.post(`/api/send-email-excel?${params.toString()}`,
                { email: emailTo },
                { headers: { Authorization: `Bearer ${token}` } }
            );

            toast.success('Correo enviado exitosamente');
            setEmailModalOpen(false);
            setEmailTo('');
        } catch (error) {
            toast.error('Error enviando correo: ' + (error.response?.data?.error || error.message));
        } finally {
            setSendingEmail(false);
        }
    };

    const handleSave = async () => {
        if (!editingVehicle) return;
        try {
            await axios.put(`/api/comment/${editingVehicle.id}`,
                { comentario: editComment },
                { headers: { Authorization: `Bearer ${token}` } }
            );

            // Update local state without refetching everything
            setVehicles(prev => prev.map(v =>
                v.id === editingVehicle.id ? { ...v, comentario: editComment } : v
            ));

            setEditingVehicle(null);
            setEditComment('');
            toast.success('Cambios guardados correctamente');
        } catch (error) {
            toast.error('Error guardando: ' + (error.response?.data?.error || error.message));
        }
    };

    return (
        <div className="flex h-screen bg-background text-gray-100 font-sans overflow-hidden relative">
            {/* Modal Edit */}
            {editingVehicle && (
                <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
                    <div className="bg-surface border border-gray-700 p-6 rounded-xl w-full max-w-lg shadow-2xl">
                        <h2 className="text-xl font-bold mb-4">Editar Observaciones</h2>
                        <div className="mb-4 text-sm text-gray-400">
                            <p><strong>VIN:</strong> {editingVehicle.vin6}</p>
                            <p><strong>Modelo:</strong> {editingVehicle.modelo}</p>
                        </div>

                        <label className="block text-sm font-medium mb-2 text-gray-300">Observaciones / Fallas / Comentarios:</label>
                        <textarea
                            className="w-full bg-background border border-gray-700 rounded-lg p-3 text-sm text-white focus:outline-none focus:border-primary h-32"
                            value={editComment}
                            onChange={(e) => setEditComment(e.target.value)}
                            placeholder="Ingrese detalles del vehículo..."
                        ></textarea>

                        <div className="flex justify-end gap-3 mt-6">
                            <button
                                onClick={() => setEditingVehicle(null)}
                                className="px-4 py-2 rounded-lg text-gray-300 hover:bg-gray-800 transition-colors"
                            >
                                Cancelar
                            </button>
                            <button
                                onClick={handleSave}
                                className="px-4 py-2 rounded-lg bg-primary hover:bg-blue-600 text-white font-medium shadow-lg shadow-blue-500/20"
                            >
                                Guardar Cambios
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal Email */}
            {emailModalOpen && (
                <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
                    <div className="bg-surface border border-gray-700 p-6 rounded-xl w-full max-w-sm shadow-2xl">
                        <h2 className="text-xl font-bold mb-4">Enviar Reporte por Email</h2>
                        <p className="text-sm text-gray-400 mb-4">Se enviará el Excel con los filtros actuales.</p>

                        <label className="block text-sm font-medium mb-2 text-gray-300">Correo destino:</label>
                        <input
                            type="email"
                            className="w-full bg-background border border-gray-700 rounded-lg p-3 text-sm text-white focus:outline-none focus:border-primary mb-4"
                            value={emailTo}
                            onChange={(e) => setEmailTo(e.target.value)}
                            placeholder="ejemplo@correo.com"
                        />

                        <div className="flex justify-end gap-3 mt-2">
                            <button
                                onClick={() => setEmailModalOpen(false)}
                                className="px-4 py-2 rounded-lg text-gray-300 hover:bg-gray-800 transition-colors"
                            >
                                Cancelar
                            </button>
                            <button
                                onClick={handleSendEmail}
                                disabled={sendingEmail}
                                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium shadow-lg disabled:opacity-50 flex items-center gap-2"
                            >
                                {sendingEmail ? 'Enviando...' : 'Enviar'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Sidebar */}
            <aside
                className={cn(
                    "bg-surface border-r border-gray-800 transition-all duration-300 flex flex-col z-20",
                    sidebarOpen ? "w-64" : "w-20"
                )}
            >
                <div className="p-4 flex items-center justify-between border-b border-gray-800 h-16">
                    <div className={cn("flex items-center gap-3", !sidebarOpen && "justify-center w-full")}>
                        <div className="bg-primary/20 p-2 rounded-lg text-primary">
                            <LayoutDashboard size={24} />
                        </div>
                        {sidebarOpen && <span className="font-bold text-lg tracking-tight">VehicleMgr</span>}
                    </div>
                    {sidebarOpen && (
                        <button onClick={() => setSidebarOpen(false)} className="text-gray-400 hover:text-white">
                            <ChevronLeft size={20} />
                        </button>
                    )}
                </div>

                {!sidebarOpen && (
                    <button onClick={() => setSidebarOpen(true)} className="mt-4 mx-auto text-gray-400 hover:text-white p-2">
                        <ChevronRight size={20} />
                    </button>
                )}

                <nav className="flex-1 p-4 space-y-2">
                    <button
                        onClick={() => {
                            setViewMode('consolidated');
                            setFilters({ dateStart: '', dateEnd: '', marca: '', nave: '', q: '' });
                        }}
                        className={cn(
                            "w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-colors relative group",
                            viewMode === 'consolidated' ? "bg-primary/10 text-primary" : "text-gray-400 hover:text-white hover:bg-gray-800",
                            !sidebarOpen && "justify-center"
                        )}
                    >
                        <LayoutDashboard size={20} />
                        {sidebarOpen && <span className="text-sm font-medium">Resumen</span>}
                    </button>
                    <button
                        onClick={() => setViewMode('detailed')}
                        className={cn(
                            "w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-colors relative group",
                            viewMode === 'detailed' ? "bg-primary/10 text-primary" : "text-gray-400 hover:text-white hover:bg-gray-800",
                            !sidebarOpen && "justify-center"
                        )}
                    >
                        <Filter size={20} />
                        {sidebarOpen && <span className="text-sm font-medium">Detalle</span>}
                    </button>
                </nav>

                <div className="p-4 border-t border-gray-800">
                    <div className={cn("flex items-center gap-3", !sidebarOpen && "justify-center")}>
                        {user.picture ? (
                            <img src={user.picture} alt="User" className="w-10 h-10 rounded-full border border-gray-600" />
                        ) : (
                            <div className="w-10 h-10 rounded-full bg-gray-600 flex items-center justify-center text-xs">
                                {user.name?.charAt(0)}
                            </div>
                        )}
                        {sidebarOpen && (
                            <div className="flex-1 overflow-hidden">
                                <p className="text-sm font-medium truncate">{user.name}</p>
                                <button onClick={logout} className="text-xs text-red-400 hover:text-red-300 flex items-center gap-1 mt-1">
                                    <LogOut size={12} /> Salir
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </aside>

            {/* Main Content */}
            <main className="flex-1 flex flex-col overflow-hidden relative">
                {/* Header */}
                <header className="h-16 bg-surface/50 backdrop-blur-md border-b border-gray-800 flex items-center justify-between px-6 z-10">
                    <h1 className="text-xl font-semibold">
                        {viewMode === 'consolidated' ? 'Resumen General' : 'Detalle de Vehículos'}
                    </h1>
                    <div className="flex gap-3">
                        <button onClick={() => document.getElementById('upload-input').click()} className="btn-primary flex items-center gap-2 px-4 py-2 rounded-lg bg-primary hover:bg-blue-600 transition-colors text-sm font-medium shadow-lg shadow-blue-500/20">
                            <Upload size={18} />
                            <span className="hidden sm:inline">Cargar Excel</span>
                        </button>
                        <input type="file" id="upload-input" className="hidden" accept=".xlsx,.xls" onChange={handleUpload} />

                        <button onClick={handleExport} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 transition-colors text-sm font-medium">
                            <FileSpreadsheet size={18} />
                            <span className="hidden sm:inline">Exportar</span>
                        </button>
                        <button onClick={() => setEmailModalOpen(true)} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-gray-700 hover:bg-gray-600 text-white transition-colors text-sm font-medium border border-gray-600">
                            <Mail size={18} />
                        </button>
                        <button onClick={handleDeleteAll} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600/10 text-red-500 hover:bg-red-600/20 border border-red-600/20 transition-colors text-sm font-medium">
                            <Trash2 size={18} />
                        </button>
                    </div>
                </header>

                {/* Filters Bar */}
                <div className="p-6 pb-0">
                    <div className="bg-surface border border-gray-800 rounded-xl p-4 flex flex-wrap gap-4 items-center shadow-lg">
                        <div className="flex items-center gap-2 text-secondary">
                            <Filter size={18} />
                            <span className="text-sm font-medium">Filtros</span>
                        </div>
                        <div className="h-6 w-px bg-gray-700 mx-2 hidden sm:block"></div>

                        <InputFilter
                            placeholder="Buscar Pedido / VIN..."
                            value={filters.q}
                            onChange={e => setFilters({ ...filters, q: e.target.value })}
                            icon={<Search size={16} />}
                        />

                        {/* Select Marca */}
                        <select
                            className="bg-background border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary text-gray-300 w-40 appearance-none"
                            value={filters.marca}
                            onChange={e => setFilters({ ...filters, marca: e.target.value })}
                        >
                            <option value="">Todas las Marcas</option>
                            {allOptions.marcas.map(m => (
                                <option key={m} value={m}>{m}</option>
                            ))}
                        </select>

                        {/* Select Nave */}
                        <select
                            className="bg-background border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary text-gray-300 w-40 appearance-none"
                            value={filters.nave}
                            onChange={e => setFilters({ ...filters, nave: e.target.value })}
                        >
                            <option value="">Todas las Naves</option>
                            {allOptions.naves.map(n => (
                                <option key={n} value={n}>{n}</option>
                            ))}
                        </select>

                        <div className="flex gap-2 ml-auto">
                            <input
                                type="date"
                                className="bg-background border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary text-gray-300"
                                value={filters.dateStart}
                                onChange={e => {
                                    const newStart = e.target.value;
                                    setFilters(prev => ({
                                        ...prev,
                                        dateStart: newStart,
                                        // Si fecha fin es menor o igual a nueva fecha inicio, limpiarla
                                        dateEnd: (prev.dateEnd && prev.dateEnd <= newStart) ? '' : prev.dateEnd
                                    }));
                                }}
                            />
                            <input
                                type="date"
                                className="bg-background border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary text-gray-300"
                                value={filters.dateEnd}
                                // La fecha mínima debe ser el día siguiente al de inicio
                                min={filters.dateStart ? new Date(new Date(filters.dateStart).getTime() + 86400000).toISOString().split('T')[0] : ''}
                                onChange={e => setFilters({ ...filters, dateEnd: e.target.value })}
                            />
                        </div>

                        {/* Reset Filters */}
                        {(filters.marca || filters.nave || filters.q || filters.dateStart || filters.dateEnd) && (
                            <button
                                onClick={() => setFilters({ dateStart: '', dateEnd: '', marca: '', nave: '', q: '' })}
                                className="text-xs text-gray-500 hover:text-white underline ml-2"
                            >
                                Limpiar
                            </button>
                        )}
                    </div>
                </div>

                {/* Content Area */}
                <div className="flex-1 p-6 overflow-auto">
                    {/* Stats Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                        <StatCard label="Total Vehículos" value={stats.total} color="text-primary" />
                        <StatCard label="Recientes (Hoy)" value={vehicles.filter(v => v.createdAt && v.createdAt.startsWith(new Date().toISOString().split('T')[0])).length} color="text-emerald-400" />
                        <StatCard label="Filtrados" value={vehicles.length} color="text-blue-400" />
                    </div>

                    {/* VIEW MODE SWITCHER */}
                    {viewMode === 'consolidated' ? (
                        /* CONSOLIDATED VIEW TABLE */
                        <div className="bg-surface border border-gray-800 rounded-xl shadow-xl overflow-hidden">
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead>
                                        <tr className="bg-gray-900/50 border-b border-gray-700 text-gray-400 uppercase tracking-wider text-xs">
                                            <th className="p-4 font-medium">Fecha</th>
                                            <th className="p-4 font-medium">Marca</th>
                                            <th className="p-4 font-medium">Nave</th>
                                            <th className="p-4 font-medium text-center">Total Autos</th>
                                            <th className="p-4 font-medium text-right">Acciones</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-800">
                                        {consolidatedList.length === 0 ? (
                                            <tr>
                                                <td colSpan="5" className="p-8 text-center text-gray-500">
                                                    No hay datos para mostrar
                                                </td>
                                            </tr>
                                        ) : (
                                            consolidatedList.map((group) => (
                                                <tr key={group.id} className="hover:bg-gray-800/50 transition-colors">
                                                    <td className="p-4 text-white font-medium">{group.date}</td>
                                                    <td className="p-4 text-gray-300">{group.marca}</td>
                                                    <td className="p-4">
                                                        <span className="px-2 py-1 rounded-md bg-blue-500/10 text-blue-400 text-xs border border-blue-500/20">
                                                            {group.nave}
                                                        </span>
                                                    </td>
                                                    <td className="p-4 text-center text-lg font-bold text-emerald-400">{group.count}</td>
                                                    <td className="p-4 text-right flex justify-end gap-2">
                                                        <button
                                                            onClick={() => handleEmailGroup(group)}
                                                            className="p-2 text-gray-400 hover:text-white bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors"
                                                            title="Enviar este grupo por correo"
                                                        >
                                                            <Mail size={16} />
                                                        </button>
                                                        <button
                                                            onClick={() => handleViewDetail(group)}
                                                            className="flex items-center gap-1 px-3 py-1 bg-primary/10 hover:bg-primary text-primary hover:text-white rounded-lg transition-colors text-xs font-medium border border-primary/20"
                                                        >
                                                            Ver Detalle <ChevronRight size={14} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    ) : (
                        /* DETAILED VIEW TABLE */
                        <div className="bg-surface border border-gray-800 rounded-xl shadow-xl overflow-hidden">
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead>
                                        <tr className="bg-gray-900/50 border-b border-gray-700 text-gray-400 uppercase tracking-wider text-xs">
                                            <th className="p-4 font-medium min-w-[100px]">Fecha</th>
                                            <th className="p-4 font-medium min-w-[100px]">Marca</th>
                                            <th className="p-4 font-medium min-w-[150px]">Modelo</th>
                                            <th className="p-4 font-medium min-w-[120px]">Nave</th>
                                            <th className="p-4 font-medium min-w-[100px]">VIN (6)</th>
                                            <th className="p-4 font-medium min-w-[100px]">Pedido</th>
                                            <th className="p-4 font-medium min-w-[100px]">Color</th>
                                            <th className="p-4 font-medium min-w-[150px]">Obs.</th>
                                            <th className="p-4 font-medium text-right min-w-[100px]">Acciones</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-800">
                                        {loading ? (
                                            <tr>
                                                <td colSpan="9" className="p-8 text-center text-gray-500">
                                                    <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full mx-auto mb-2"></div>
                                                    Cargando datos...
                                                </td>
                                            </tr>
                                        ) : vehicles.length === 0 ? (
                                            <tr>
                                                <td colSpan="9" className="p-8 text-center text-gray-500">
                                                    No se encontraron resultados
                                                </td>
                                            </tr>
                                        ) : (
                                            vehicles.map((v) => (
                                                <tr key={v.id} className="hover:bg-gray-800/50 transition-colors group">
                                                    <td className="p-4 text-gray-400 whitespace-nowrap">
                                                        {v.createdAt ? new Date(v.createdAt).toLocaleDateString() : '-'}
                                                    </td>
                                                    <td className="p-4 font-medium text-white">{v.marca || '-'}</td>
                                                    <td className="p-4 text-gray-300">{v.modelo || '-'}</td>
                                                    <td className="p-4">
                                                        {v.nave ? (
                                                            <span className="px-2 py-1 rounded-md bg-blue-500/10 text-blue-400 text-xs border border-blue-500/20">
                                                                {v.nave}
                                                            </span>
                                                        ) : '-'}
                                                    </td>
                                                    <td className="p-4 font-mono text-emerald-400">{v.vin6 || v.serie}</td>
                                                    <td className="p-4">{v.pedido || '-'}</td>
                                                    <td className="p-4">{v.colorExterior || '-'}</td>
                                                    <td className="p-4 relative">
                                                        <span className="truncate block max-w-[150px]" title={v.comentario}>
                                                            {v.comentario || '-'}
                                                        </span>
                                                    </td>
                                                    <td className="p-4 text-right">
                                                        <button
                                                            onClick={() => handleEdit(v)}
                                                            className="text-primary hover:text-white px-3 py-1 bg-primary/10 hover:bg-primary rounded transition-all text-xs font-medium border border-primary/20"
                                                        >
                                                            Editar
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            <div className="p-4 border-t border-gray-800 bg-gray-900/30 text-xs text-gray-500 flex justify-between items-center">
                                <span>Mostrando {vehicles.length} registros</span>
                                <div className="flex gap-1">
                                    <button className="px-2 py-1 bg-surface border border-gray-700 rounded hover:bg-gray-700 disabled:opacity-50" disabled>Ant</button>
                                    <button className="px-2 py-1 bg-surface border border-gray-700 rounded hover:bg-gray-700 disabled:opacity-50" disabled>Sig</button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </main>
        </div>
    );
}

// Subcomponents
function NavItem({ icon, label, active, open }) {
    return (
        <button
            className={cn(
                "w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-colors relative group",
                active ? "bg-primary/10 text-primary" : "text-gray-400 hover:text-white hover:bg-gray-800",
                !open && "justify-center"
            )}
        >
            {icon}
            {open && <span className="text-sm font-medium">{label}</span>}
            {!open && (
                <div className="absolute left-full ml-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 whitespace-nowrap z-50 pointer-events-none">
                    {label}
                </div>
            )}
        </button>
    );
}

function InputFilter({ icon, ...props }) {
    return (
        <div className="relative group">
            {icon && <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 group-focus-within:text-primary transition-colors">{icon}</div>}
            <input
                {...props}
                className={cn(
                    "bg-background border border-gray-700 rounded-lg py-2 text-sm focus:outline-none focus:border-primary text-gray-300 w-40 transition-all",
                    icon ? "pl-9 pr-3" : "px-3"
                )}
            />
        </div>
    );
}

function StatCard({ label, value, color }) {
    return (
        <div className="bg-surface border border-gray-800 p-4 rounded-xl shadow-lg">
            <p className="text-xs text-secondary uppercase tracking-wider mb-1">{label}</p>
            <p className={cn("text-2xl font-bold", color)}>{value}</p>
        </div>
    );
}
