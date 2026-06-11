/* ============================================
   SISTEMA DE RESERVAS - FRONTEND SEGURO
   Valida datos, previene XSS, rate limiting
   ============================================ */

// ============================================
// CONFIGURACIÓN - REEMPLAZA CON TUS DATOS DE SUPABASE
// ============================================
const SUPABASE_URL = 'https://TU-PROYECTO.supabase.co';
const SUPABASE_ANON_KEY = 'TU-ANON-KEY';

// ============================================
// SEGURIDAD: Sanitización anti-XSS
// ============================================
function sanitizeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function sanitizeInput(input) {
    return input
        .replace(/[<>]/g, '')
        .replace(/javascript:/gi, '')
        .replace(/on\w+=/gi, '')
        .trim();
}

// ============================================
// VALIDACIÓN DE FORMULARIO
// ============================================
const validators = {
    nombre: (value) => {
        if (!value || value.length < 2) return 'El nombre debe tener al menos 2 caracteres';
        if (value.length > 100) return 'El nombre es demasiado largo';
        if (!/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/.test(value)) return 'Solo se permiten letras y espacios';
        return null;
    },
    telefono: (value) => {
        if (!value) return 'El teléfono es obligatorio';
        if (!/^[+]?[0-9\s\-]{8,20}$/.test(value)) return 'Formato de teléfono inválido';
        return null;
    },
    email: (value) => {
        if (!value) return null; // Opcional
        if (value.length > 255) return 'Email demasiado largo';
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'Formato de email inválido';
        return null;
    },
    servicio: (value) => {
        if (!value) return 'Selecciona un servicio';
        const validos = ['manicura_basica', 'manicura_semi', 'manicura_gel', 'pedicura_basica', 
                        'pedicura_semi', 'pedicura_gel', 'combo_mani_pedi', 'nail_art', 'retirado'];
        if (!validos.includes(value)) return 'Servicio no válido';
        return null;
    },
    fecha: (value) => {
        if (!value) return 'Selecciona una fecha';
        const fecha = new Date(value);
        const hoy = new Date();
        hoy.setHours(0, 0, 0, 0);
        const maxFecha = new Date();
        maxFecha.setMonth(maxFecha.getMonth() + 3);

        if (fecha < hoy) return 'No puedes reservar en el pasado';
        if (fecha > maxFecha) return 'Solo puedes reservar hasta 3 meses adelante';

        const diaSemana = fecha.getDay();
        if (diaSemana === 0) return 'No abrimos los domingos';

        return null;
    },
    hora: (value) => {
        if (!value) return 'Selecciona una hora';
        const [horas, minutos] = value.split(':').map(Number);
        if (horas < 10 || horas >= 20) return 'Horario: 10:00 - 20:00';
        return null;
    },
    acepto: (value) => {
        if (!value) return 'Debes aceptar los términos';
        return null;
    }
};

// ============================================
// RATE LIMITING (protección contra spam)
// ============================================
const RateLimiter = {
    STORAGE_KEY: 'reserva_intentos',
    MAX_ATTEMPTS: 5,
    WINDOW_MS: 15 * 60 * 1000, // 15 minutos
    BLOCK_MS: 60 * 60 * 1000,  // 1 hora de bloqueo

    getAttempts() {
        const data = localStorage.getItem(this.STORAGE_KEY);
        return data ? JSON.parse(data) : { count: 0, firstAttempt: null, blockedUntil: null };
    },

    saveAttempts(attempts) {
        localStorage.setItem(this.STORAGE_KEY, JSON.stringify(attempts));
    },

    canSubmit() {
        const attempts = this.getAttempts();
        const now = Date.now();

        // Verificar bloqueo
        if (attempts.blockedUntil && now < attempts.blockedUntil) {
            const minsLeft = Math.ceil((attempts.blockedUntil - now) / 60000);
            return { allowed: false, message: `Demasiados intentos. Espera ${minsLeft} minutos.` };
        }

        // Resetear si pasó la ventana
        if (attempts.firstAttempt && now - attempts.firstAttempt > this.WINDOW_MS) {
            this.saveAttempts({ count: 1, firstAttempt: now, blockedUntil: null });
            return { allowed: true };
        }

        // Verificar límite
        if (attempts.count >= this.MAX_ATTEMPTS) {
            const blockedUntil = now + this.BLOCK_MS;
            this.saveAttempts({ ...attempts, blockedUntil });
            return { allowed: false, message: 'Demasiados intentos. Espera 1 hora.' };
        }

        return { allowed: true };
    },

    recordAttempt() {
        const attempts = this.getAttempts();
        const now = Date.now();
        if (!attempts.firstAttempt) attempts.firstAttempt = now;
        attempts.count++;
        this.saveAttempts(attempts);
    },

    clear() {
        localStorage.removeItem(this.STORAGE_KEY);
    }
};

// ============================================
// HORARIOS DISPONIBLES
// ============================================
const HORARIOS = [
    '10:00', '10:30', '11:00', '11:30', '12:00', '12:30',
    '13:00', '13:30', '14:00', '14:30', '15:00', '15:30',
    '16:00', '16:30', '17:00', '17:30', '18:00', '18:30',
    '19:00', '19:30'
];

// ============================================
// INICIALIZACIÓN
// ============================================
document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('reservaForm');
    const fechaInput = document.getElementById('fecha');
    const horaSelect = document.getElementById('hora');
    const notasInput = document.getElementById('notas');
    const resultadoDiv = document.getElementById('mensajeResultado');

    // Establecer fecha mínima (hoy)
    const hoy = new Date().toISOString().split('T')[0];
    fechaInput.setAttribute('min', hoy);

    // Contador de caracteres para notas
    notasInput.addEventListener('input', (e) => {
        const count = e.target.value.length;
        e.target.nextElementSibling.textContent = `${count} / 500`;
    });

    // Cargar horarios cuando se selecciona fecha
    fechaInput.addEventListener('change', async () => {
        const fecha = fechaInput.value;
        if (!fecha) return;

        // Validar fecha
        const error = validators.fecha(fecha);
        if (error) {
            showFieldError('fecha', error);
            horaSelect.disabled = true;
            return;
        }
        clearFieldError('fecha');

        // Cargar horarios disponibles
        await cargarHorariosDisponibles(fecha);
    });

    // Validación en tiempo real
    const inputs = form.querySelectorAll('input, select, textarea');
    inputs.forEach(input => {
        input.addEventListener('blur', () => validateField(input));
        input.addEventListener('input', () => {
            if (input.classList.contains('error')) {
                validateField(input);
            }
        });
    });

    // Submit del formulario
    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        // Rate limiting
        const rateCheck = RateLimiter.canSubmit();
        if (!rateCheck.allowed) {
            showResultado(rateCheck.message, 'error');
            return;
        }

        // Validar todos los campos
        let isValid = true;
        inputs.forEach(input => {
            if (validateField(input) !== null) isValid = false;
        });

        if (!isValid) {
            showResultado('Por favor corrige los errores marcados', 'error');
            return;
        }

        // Recolectar y sanitizar datos
        const formData = {
            nombre: sanitizeInput(document.getElementById('nombre').value),
            telefono: sanitizeInput(document.getElementById('telefono').value),
            email: sanitizeInput(document.getElementById('email').value) || null,
            servicio: document.getElementById('servicio').value,
            fecha: document.getElementById('fecha').value,
            hora: document.getElementById('hora').value,
            notas: sanitizeInput(document.getElementById('notas').value) || null
        };

        // Enviar reserva
        await enviarReserva(formData);
    });
});

// ============================================
// FUNCIONES DE VALIDACIÓN
// ============================================
function validateField(input) {
    const fieldName = input.name;
    const validator = validators[fieldName];

    if (!validator) return null;

    const value = input.type === 'checkbox' ? input.checked : input.value;
    const error = validator(value);

    if (error) {
        showFieldError(fieldName, error);
        return error;
    } else {
        clearFieldError(fieldName);
        return null;
    }
}

function showFieldError(fieldName, message) {
    const input = document.querySelector(`[name="${fieldName}"]`);
    const errorSpan = document.getElementById(`error-${fieldName}`);

    if (input) input.classList.add('error');
    if (errorSpan) {
        errorSpan.textContent = sanitizeHTML(message);
        errorSpan.classList.add('visible');
    }
}

function clearFieldError(fieldName) {
    const input = document.querySelector(`[name="${fieldName}"]`);
    const errorSpan = document.getElementById(`error-${fieldName}`);

    if (input) input.classList.remove('error');
    if (errorSpan) {
        errorSpan.textContent = '';
        errorSpan.classList.remove('visible');
    }
}

// ============================================
// CARGAR HORARIOS DISPONIBLES
// ============================================
async function cargarHorariosDisponibles(fecha) {
    const horaSelect = document.getElementById('hora');
    horaSelect.innerHTML = '<option value="" disabled selected>Cargando horarios...</option>';
    horaSelect.disabled = true;

    try {
        // Simulación: En producción, esto consultaría tu API/Supabase
        // const response = await fetch(`${SUPABASE_URL}/rest/v1/reservas?fecha=eq.${fecha}`, {
        //     headers: { 'apikey': SUPABASE_ANON_KEY }
        // });
        // const reservas = await response.json();
        // const horasOcupadas = reservas.map(r => r.hora);

        // Simulación de horarios ocupados
        const horasOcupadas = await simularHorasOcupadas(fecha);

        const horasDisponibles = HORARIOS.filter(h => !horasOcupadas.includes(h));

        horaSelect.innerHTML = '<option value="" disabled selected>Selecciona hora</option>';

        if (horasDisponibles.length === 0) {
            horaSelect.innerHTML = '<option value="" disabled>No hay horarios disponibles</option>';
        } else {
            horasDisponibles.forEach(hora => {
                const option = document.createElement('option');
                option.value = hora;
                option.textContent = hora;
                horaSelect.appendChild(option);
            });
            horaSelect.disabled = false;
        }
    } catch (error) {
        console.error('Error cargando horarios:', error);
        horaSelect.innerHTML = '<option value="" disabled>Error al cargar</option>';
    }
}

async function simularHorasOcupadas(fecha) {
    // En producción: consultar Supabase
    // return fetch(`${SUPABASE_URL}/rest/v1/reservas?fecha=eq.${fecha}&select=hora`, ...)

    // Simulación aleatoria para demo
    const seed = fecha.split('').reduce((a, b) => a + b.charCodeAt(0), 0);
    const ocupadas = [];
    for (let i = 0; i < HORARIOS.length; i++) {
        if ((seed + i) % 3 === 0) ocupadas.push(HORARIOS[i]);
    }
    return ocupadas;
}

// ============================================
// ENVIAR RESERVA A SUPABASE
// ============================================
async function enviarReserva(datos) {
    const btn = document.getElementById('btnSubmit');
    const btnText = btn.querySelector('.btn-text');
    const btnLoading = btn.querySelector('.btn-loading');

    // Estado de carga
    btn.disabled = true;
    btnText.hidden = true;
    btnLoading.hidden = false;

    try {
        // En producción, enviar a tu API segura (no directamente a Supabase desde el frontend)
        // Esto evita exponer tu anon key y permite validación server-side

        const response = await fetch('/api/reservas', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest'
            },
            body: JSON.stringify(datos)
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.message || 'Error al procesar la reserva');
        }

        const result = await response.json();

        // Éxito
        RateLimiter.recordAttempt();
        showResultado(
            `✅ ¡Reserva confirmada!\n\n` +
            `Hola ${sanitizeHTML(datos.nombre)}, tu cita para ${sanitizeHTML(datos.servicio.replace('_', ' '))} ` +
            `está programada para el ${datos.fecha} a las ${datos.hora}.\n\n` +
            `Te enviaremos un recordatorio al ${sanitizeHTML(datos.telefono)}.`,
            'success'
        );

        document.getElementById('reservaForm').reset();
        document.getElementById('hora').disabled = true;
        document.getElementById('hora').innerHTML = '<option value="" disabled selected>Primero selecciona fecha</option>';

    } catch (error) {
        console.error('Error:', error);
        showResultado(`❌ ${sanitizeHTML(error.message || 'Error al procesar la reserva. Intenta de nuevo.')}`, 'error');
        RateLimiter.recordAttempt();
    } finally {
        btn.disabled = false;
        btnText.hidden = false;
        btnLoading.hidden = true;
    }
}

function showResultado(mensaje, tipo) {
    const div = document.getElementById('mensajeResultado');
    div.innerHTML = mensaje.replace(/\n/g, '<br>');
    div.className = `mensaje-resultado ${tipo}`;
    div.hidden = false;

    // Auto-ocultar después de 10 segundos si es éxito
    if (tipo === 'success') {
        setTimeout(() => {
            div.hidden = true;
        }, 10000);
    }
}
