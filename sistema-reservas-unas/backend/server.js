/* ============================================
   BACKEND API - SISTEMA DE RESERVAS
   Node.js + Express + Supabase
   Seguridad: Rate limiting, validación, sanitización
   ============================================ */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { body, validationResult } = require('express-validator');
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// ============================================
// CONFIGURACIÓN SUPABASE
// ============================================
const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_KEY // Service key (nunca expuesta al frontend)
);

// ============================================
// MIDDLEWARE DE SEGURIDAD
// ============================================

// Helmet: Headers de seguridad
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            scriptSrc: ["'self'"],
            imgSrc: ["'self'", "data:", "https:"],
            connectSrc: ["'self'"],
            fontSrc: ["'self'"],
            objectSrc: ["'none'"],
            mediaSrc: ["'self'"],
            frameSrc: ["'none'"],
        },
    },
    hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));

// CORS configurado
app.use(cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5500',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    credentials: true
}));

// Rate limiting global
const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 100, // 100 requests por IP
    message: { error: 'Demasiadas peticiones. Intenta más tarde.' },
    standardHeaders: true,
    legacyHeaders: false,
});
app.use(globalLimiter);

// Rate limiting específico para reservas (más estricto)
const reservaLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hora
    max: 5, // 5 reservas por IP por hora
    message: { error: 'Límite de reservas alcanzado. Intenta más tarde.' },
    skipSuccessfulRequests: false
});

// Body parser con límite
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// ============================================
// MIDDLEWARE DE AUTENTICACIÓN (Admin)
// ============================================
const autenticarAdmin = async (req, res, next) => {
    const token = req.headers.authorization?.replace('Bearer ', '');

    if (!token) {
        return res.status(401).json({ error: 'Token requerido' });
    }

    try {
        const { data: { user }, error } = await supabase.auth.getUser(token);

        if (error || !user) {
            return res.status(401).json({ error: 'Token inválido' });
        }

        // Verificar si es admin (usando metadata o tabla de roles)
        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single();

        if (!profile || profile.role !== 'admin') {
            return res.status(403).json({ error: 'Acceso denegado' });
        }

        req.user = user;
        next();
    } catch (error) {
        console.error('Error auth:', error);
        res.status(500).json({ error: 'Error de autenticación' });
    }
};

// ============================================
// SANITIZACIÓN
// ============================================
function sanitizarTexto(texto) {
    if (!texto) return null;
    return texto
        .trim()
        .replace(/[<>]/g, '')
        .replace(/javascript:/gi, '')
        .replace(/on\w+=/gi, '')
        .substring(0, 500);
}

function sanitizarTelefono(telefono) {
    return telefono.replace(/[^0-9+\s\-]/g, '').substring(0, 20);
}

function sanitizarEmail(email) {
    if (!email) return null;
    return email.toLowerCase().trim().substring(0, 255);
}

// ============================================
// VALIDACIÓN DE RESERVAS
// ============================================
const validarReserva = [
    body('nombre')
        .trim()
        .isLength({ min: 2, max: 100 }).withMessage('Nombre: 2-100 caracteres')
        .matches(/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/).withMessage('Solo letras y espacios')
        .escape(),

    body('telefono')
        .trim()
        .isLength({ min: 8, max: 20 }).withMessage('Teléfono: 8-20 caracteres')
        .matches(/^[+]?[0-9\s\-]+$/).withMessage('Formato de teléfono inválido'),

    body('email')
        .optional({ checkFalsy: true })
        .isEmail().withMessage('Email inválido')
        .normalizeEmail()
        .isLength({ max: 255 }),

    body('servicio')
        .isIn(['manicura_basica', 'manicura_semi', 'manicura_gel', 
               'pedicura_basica', 'pedicura_semi', 'pedicura_gel',
               'combo_mani_pedi', 'nail_art', 'retirado'])
        .withMessage('Servicio no válido'),

    body('fecha')
        .isISO8601().withMessage('Fecha inválida')
        .isAfter(new Date().toISOString().split('T')[0])
        .withMessage('La fecha debe ser futura')
        .custom((value) => {
            const fecha = new Date(value);
            const maxFecha = new Date();
            maxFecha.setMonth(maxFecha.getMonth() + 3);
            if (fecha > maxFecha) {
                throw new Error('Máximo 3 meses de antelación');
            }
            // No domingos
            if (fecha.getDay() === 0) {
                throw new Error('No abrimos los domingos');
            }
            return true;
        }),

    body('hora')
        .matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/)
        .withMessage('Formato de hora inválido (HH:MM)')
        .custom((value) => {
            const [horas, minutos] = value.split(':').map(Number);
            if (horas < 10 || horas >= 20) {
                throw new Error('Horario: 10:00 - 20:00');
            }
            if (minutos % 30 !== 0) {
                throw new Error('Solo horarios en punto o y media');
            }
            return true;
        }),

    body('notas')
        .optional()
        .trim()
        .isLength({ max: 500 }).withMessage('Máximo 500 caracteres')
        .escape()
];

// ============================================
// RUTAS API
// ============================================

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ============================================
// CREAR RESERVA (público)
// ============================================
app.post('/api/reservas', reservaLimiter, validarReserva, async (req, res) => {
    // Verificar errores de validación
    const errores = validationResult(req);
    if (!errores.isEmpty()) {
        return res.status(400).json({
            error: 'Datos inválidos',
            detalles: errores.array().map(e => e.msg)
        });
    }

    try {
        const { nombre, telefono, email, servicio, fecha, hora, notas } = req.body;

        // Sanitizar datos
        const datosLimpios = {
            nombre: sanitizarTexto(nombre),
            telefono: sanitizarTelefono(telefono),
            email: sanitizarEmail(email),
            servicio,
            fecha,
            hora,
            notas: sanitizarTexto(notas),
            estado: 'pendiente',
            ip_address: req.ip,
            user_agent: req.headers['user-agent']?.substring(0, 255)
        };

        // Verificar que el horario no esté ocupado
        const { data: existente, error: errorCheck } = await supabase
            .from('reservas')
            .select('id')
            .eq('fecha', fecha)
            .eq('hora', hora)
            .not('estado', 'eq', 'cancelada')
            .single();

        if (existente) {
            return res.status(409).json({
                error: 'Este horario ya está reservado. Por favor selecciona otro.'
            });
        }

        // Verificar límite de reservas por teléfono (anti-spam)
        const { data: reservasTelefono } = await supabase
            .from('reservas')
            .select('id')
            .eq('telefono', datosLimpios.telefono)
            .eq('fecha', fecha)
            .not('estado', 'eq', 'cancelada');

        if (reservasTelefono && reservasTelefono.length >= 2) {
            return res.status(429).json({
                error: 'Máximo 2 reservas por día con el mismo teléfono'
            });
        }

        // Insertar reserva
        const { data, error } = await supabase
            .from('reservas')
            .insert([datosLimpios])
            .select()
            .single();

        if (error) {
            console.error('Error Supabase:', error);
            return res.status(500).json({ error: 'Error al guardar la reserva' });
        }

        // Respuesta exitosa (sin datos sensibles)
        res.status(201).json({
            success: true,
            message: 'Reserva creada correctamente',
            reserva: {
                id: data.id,
                fecha: data.fecha,
                hora: data.hora,
                servicio: data.servicio
            }
        });

    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// ============================================
// OBTENER RESERVAS (admin - requiere auth)
// ============================================
app.get('/api/reservas', autenticarAdmin, async (req, res) => {
    try {
        const { fecha, estado, servicio, limit = 50, offset = 0 } = req.query;

        let query = supabase
            .from('reservas')
            .select('*', { count: 'exact' })
            .order('fecha', { ascending: false })
            .order('hora', { ascending: true })
            .range(offset, offset + limit - 1);

        if (fecha) query = query.eq('fecha', fecha);
        if (estado) query = query.eq('estado', estado);
        if (servicio) query = query.eq('servicio', servicio);

        const { data, error, count } = await query;

        if (error) throw error;

        res.json({
            reservas: data,
            total: count,
            limit: parseInt(limit),
            offset: parseInt(offset)
        });

    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({ error: 'Error al obtener reservas' });
    }
});

// ============================================
// OBTENER HORARIOS DISPONIBLES (público)
// ============================================
app.get('/api/horarios/:fecha', async (req, res) => {
    try {
        const { fecha } = req.params;

        // Validar fecha
        if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
            return res.status(400).json({ error: 'Formato de fecha inválido (YYYY-MM-DD)' });
        }

        const fechaObj = new Date(fecha + 'T00:00:00');
        const hoy = new Date();
        hoy.setHours(0, 0, 0, 0);

        if (fechaObj < hoy) {
            return res.status(400).json({ error: 'No se pueden consultar fechas pasadas' });
        }

        // Horarios disponibles
        const todosHorarios = [
            '10:00', '10:30', '11:00', '11:30', '12:00', '12:30',
            '13:00', '13:30', '14:00', '14:30', '15:00', '15:30',
            '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30'
        ];

        // Obtener horarios ocupados
        const { data: ocupadas, error } = await supabase
            .from('reservas')
            .select('hora')
            .eq('fecha', fecha)
            .not('estado', 'eq', 'cancelada');

        if (error) throw error;

        const horasOcupadas = ocupadas ? ocupadas.map(r => r.hora) : [];
        const disponibles = todosHorarios.filter(h => !horasOcupadas.includes(h));

        res.json({
            fecha,
            disponibles,
            ocupados: horasOcupadas
        });

    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({ error: 'Error al consultar horarios' });
    }
});

// ============================================
// ACTUALIZAR ESTADO DE RESERVA (admin)
// ============================================
app.put('/api/reservas/:id/estado', autenticarAdmin, [
    body('estado')
        .isIn(['pendiente', 'confirmada', 'completada', 'cancelada'])
        .withMessage('Estado no válido')
], async (req, res) => {
    const errores = validationResult(req);
    if (!errores.isEmpty()) {
        return res.status(400).json({ error: errores.array()[0].msg });
    }

    try {
        const { id } = req.params;
        const { estado } = req.body;

        const { data, error } = await supabase
            .from('reservas')
            .update({ estado, updated_at: new Date().toISOString() })
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;

        res.json({ success: true, reserva: data });

    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({ error: 'Error al actualizar reserva' });
    }
});

// ============================================
// ESTADÍSTICAS (admin)
// ============================================
app.get('/api/estadisticas', autenticarAdmin, async (req, res) => {
    try {
        // Reservas por estado
        const { data: porEstado } = await supabase
            .from('reservas')
            .select('estado')
            .gte('fecha', new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);

        // Ingresos por mes
        const { data: porMes } = await supabase
            .from('reservas')
            .select('fecha, servicio, estado')
            .not('estado', 'eq', 'cancelada')
            .gte('fecha', new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);

        res.json({
            porEstado: porEstado || [],
            porMes: porMes || [],
            totalReservas: porEstado?.length || 0
        });

    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({ error: 'Error al obtener estadísticas' });
    }
});

// ============================================
// MANEJO DE ERRORES
// ============================================
app.use((err, req, res, next) => {
    console.error('Error no manejado:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
});

// Ruta no encontrada
app.use((req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada' });
});

// ============================================
// INICIAR SERVIDOR
// ============================================
app.listen(PORT, () => {
    console.log(`🚀 Servidor corriendo en puerto ${PORT}`);
    console.log(`📅 API de reservas lista`);
});

module.exports = app;
