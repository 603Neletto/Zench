/* ============================================
   PANEL DE ADMINISTRACIÓN - JAVASCRIPT
   ============================================ */

// ============================================
// CONFIGURACIÓN
// ============================================
const API_URL = '/api'; // Cambiar por tu URL real

// Precios de servicios
const PRECIOS_SERVICIOS = {
    manicura_basica: 15,
    manicura_semi: 25,
    manicura_gel: 30,
    pedicura_basica: 20,
    pedicura_semi: 30,
    combo_mani_pedi: 40,
    nail_art: 10,
    retirado: 10
};

const NOMBRES_SERVICIOS = {
    manicura_basica: 'Manicura Básica',
    manicura_semi: 'Manicura Semipermanente',
    manicura_gel: 'Manicura en Gel',
    pedicura_basica: 'Pedicura Básica',
    pedicura_semi: 'Pedicura Semipermanente',
    combo_mani_pedi: 'Combo Mani + Pedi',
    nail_art: 'Nail Art',
    retirado: 'Retirado de Producto'
};

// ============================================
// DATOS DE EJEMPLO (simulación)
// ============================================
let reservas = [
    {
        id: '1',
        nombre: 'María García',
        telefono: '+34 612 345 678',
        email: 'maria@email.com',
        servicio: 'manicura_semi',
        fecha: '2026-06-11',
        hora: '10:30',
        estado: 'confirmada',
        notas: 'Primera vez',
        creado_en: '2026-06-10T14:30:00Z'
    },
    {
        id: '2',
        nombre: 'Ana López',
        telefono: '+34 623 456 789',
        email: null,
        servicio: 'pedicura_basica',
        fecha: '2026-06-11',
        hora: '11:00',
        estado: 'pendiente',
        notas: '',
        creado_en: '2026-06-11T08:15:00Z'
    },
    {
        id: '3',
        nombre: 'Carmen Ruiz',
        telefono: '+34 634 567 890',
        email: 'carmen@email.com',
        servicio: 'combo_mani_pedi',
        fecha: '2026-06-11',
        hora: '14:00',
        estado: 'confirmada',
        notas: 'Alergia a ciertos esmaltes',
        creado_en: '2026-06-09T16:45:00Z'
    },
    {
        id: '4',
        nombre: 'Laura Martínez',
        telefono: '+34 645 678 901',
        email: null,
        servicio: 'manicura_gel',
        fecha: '2026-06-12',
        hora: '10:00',
        estado: 'pendiente',
        notas: '',
        creado_en: '2026-06-11T09:20:00Z'
    },
    {
        id: '5',
        nombre: 'Sofía Hernández',
        telefono: '+34 656 789 012',
        email: 'sofia@email.com',
        servicio: 'nail_art',
        fecha: '2026-06-11',
        hora: '16:30',
        estado: 'cancelada',
        notas: 'Canceló por enfermedad',
        creado_en: '2026-06-08T11:00:00Z'
    }
];

// ============================================
// INICIALIZACIÓN
// ============================================
document.addEventListener('DOMContentLoaded', () => {
    // Fecha actual
    const hoy = new Date().toISOString().split('T')[0];
    document.getElementById('fechaActual').textContent = formatearFecha(hoy);
    document.getElementById('filterFecha').value = hoy;

    // Navegación
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const section = item.dataset.section;
            cambiarSeccion(section);
        });
    });

    // Filtros
    document.getElementById('filterFecha').addEventListener('change', cargarReservas);
    document.getElementById('filterEstado').addEventListener('change', cargarReservas);
    document.getElementById('filterServicio').addEventListener('change', cargarReservas);
    document.getElementById('btnRefresh').addEventListener('click', cargarReservas);

    // Modal
    document.getElementById('btnNuevaReserva').addEventListener('click', abrirModal);
    document.getElementById('formNuevaReserva').addEventListener('submit', crearReservaManual);

    // Logout
    document.getElementById('btnLogout').addEventListener('click', () => {
        if (confirm('¿Cerrar sesión?')) {
            window.location.href = 'login.html';
        }
    });

    // Cargar datos iniciales
    cargarReservas();
    generarCalendario();
    inicializarGraficos();
    cargarConfiguracionPrecios();
});

// ============================================
// NAVEGACIÓN
// ============================================
function cambiarSeccion(seccion) {
    // Actualizar navegación
    document.querySelectorAll('.nav-item').forEach(item => {
        item.classList.toggle('active', item.dataset.section === seccion);
    });

    // Mostrar sección
    document.querySelectorAll('.section').forEach(sec => {
        sec.classList.toggle('active', sec.id === `section-${seccion}`);
    });

    // Actualizar título
    const titulos = {
        reservas: 'Reservas del Día',
        calendario: 'Calendario de Reservas',
        estadisticas: 'Estadísticas',
        configuracion: 'Configuración'
    };
    document.getElementById('pageTitle').textContent = titulos[seccion] || 'Panel';
}

// ============================================
// CARGAR RESERVAS
// ============================================
function cargarReservas() {
    const fechaFiltro = document.getElementById('filterFecha').value;
    const estadoFiltro = document.getElementById('filterEstado').value;
    const servicioFiltro = document.getElementById('filterServicio').value;

    let filtradas = reservas;

    if (fechaFiltro) {
        filtradas = filtradas.filter(r => r.fecha === fechaFiltro);
    }
    if (estadoFiltro !== 'todos') {
        filtradas = filtradas.filter(r => r.estado === estadoFiltro);
    }
    if (servicioFiltro !== 'todos') {
        filtradas = filtradas.filter(r => r.servicio === servicioFiltro);
    }

    // Ordenar por hora
    filtradas.sort((a, b) => a.hora.localeCompare(b.hora));

    renderizarTabla(filtradas);
    actualizarStats(filtradas);
}

function renderizarTabla(reservasFiltradas) {
    const tbody = document.getElementById('tbodyReservas');
    const emptyState = document.getElementById('emptyState');

    if (reservasFiltradas.length === 0) {
        tbody.innerHTML = '';
        emptyState.hidden = false;
        return;
    }

    emptyState.hidden = true;

    tbody.innerHTML = reservasFiltradas.map(r => `
        <tr data-id="${r.id}">
            <td><strong>${r.hora}</strong></td>
            <td>${escaparHTML(r.nombre)}</td>
            <td>${escaparHTML(r.telefono)}</td>
            <td>${NOMBRES_SERVICIOS[r.servicio] || r.servicio}</td>
            <td><span class="badge badge-${r.estado}">${r.estado}</span></td>
            <td>${escaparHTML(r.notas || '-')}</td>
            <td class="actions-cell">
                ${r.estado === 'pendiente' ? `<button class="btn-action btn-confirmar" onclick="cambiarEstado('${r.id}', 'confirmada')">✓</button>` : ''}
                ${r.estado === 'confirmada' ? `<button class="btn-action btn-completar" onclick="cambiarEstado('${r.id}', 'completada')">✓✓</button>` : ''}
                ${r.estado !== 'cancelada' && r.estado !== 'completada' ? `<button class="btn-action btn-cancelar" onclick="cambiarEstado('${r.id}', 'cancelada')">✕</button>` : ''}
                <button class="btn-action btn-editar" onclick="editarReserva('${r.id}')">✎</button>
            </td>
        </tr>
    `).join('');
}

function actualizarStats(reservasFiltradas) {
    document.getElementById('statTotal').textContent = reservasFiltradas.length;
    document.getElementById('statPendientes').textContent = reservasFiltradas.filter(r => r.estado === 'pendiente').length;
    document.getElementById('statConfirmadas').textContent = reservasFiltradas.filter(r => r.estado === 'confirmada').length;

    const ingresos = reservasFiltradas
        .filter(r => r.estado !== 'cancelada')
        .reduce((sum, r) => sum + (PRECIOS_SERVICIOS[r.servicio] || 0), 0);
    document.getElementById('statIngresos').textContent = ingresos + '€';
}

// ============================================
// ACCIONES DE RESERVA
// ============================================
function cambiarEstado(id, nuevoEstado) {
    const reserva = reservas.find(r => r.id === id);
    if (!reserva) return;

    const confirmar = confirm(`¿Cambiar estado de "${escaparHTML(reserva.nombre)}" a ${nuevoEstado}?`);
    if (!confirmar) return;

    // En producción: enviar a API
    reserva.estado = nuevoEstado;
    cargarReservas();
    generarCalendario();

    // Notificación visual
    mostrarNotificacion(`Reserva de ${escaparHTML(reserva.nombre)} marcada como ${nuevoEstado}`, 'success');
}

function editarReserva(id) {
    const reserva = reservas.find(r => r.id === id);
    if (!reserva) return;

    const nuevaNota = prompt('Notas adicionales:', reserva.notas || '');
    if (nuevaNota !== null) {
        reserva.notas = nuevaNota;
        cargarReservas();
        mostrarNotificacion('Notas actualizadas', 'info');
    }
}

// ============================================
// CALENDARIO
// ============================================
let calCurrentDate = new Date();

function generarCalendario() {
    const grid = document.getElementById('calendarGrid');
    const monthYear = document.getElementById('calMonthYear');

    const year = calCurrentDate.getFullYear();
    const month = calCurrentDate.getMonth();

    const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
                   'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    monthYear.textContent = `${meses[month]} ${year}`;

    const primerDia = new Date(year, month, 1).getDay();
    const diasEnMes = new Date(year, month + 1, 0).getDate();
    const diasMesAnterior = new Date(year, month, 0).getDate();

    let html = '';

    // Días de la semana
    const diasSemana = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    diasSemana.forEach(dia => {
        html += `<div class="cal-day-header">${dia}</div>`;
    });

    // Días del mes anterior
    for (let i = primerDia - 1; i > 0; i--) {
        html += `<div class="cal-day other-month"><span class="day-number">${diasMesAnterior - i + 1}</span></div>`;
    }

    // Días del mes actual
    const hoy = new Date();
    for (let dia = 1; dia <= diasEnMes; dia++) {
        const fechaStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
        const reservasDia = reservas.filter(r => r.fecha === fechaStr);

        const isToday = hoy.getFullYear() === year && hoy.getMonth() === month && hoy.getDate() === dia;
        const todayClass = isToday ? 'today' : '';

        const dots = reservasDia.length > 0 ? `
            <div class="day-dots">
                ${reservasDia.slice(0, 4).map(r => `<span class="dot ${r.estado}"></span>`).join('')}
            </div>
        ` : '';

        html += `
            <div class="cal-day ${todayClass}" onclick="seleccionarFechaCalendario('${fechaStr}')">
                <span class="day-number">${dia}</span>
                ${dots}
            </div>
        `;
    }

    grid.innerHTML = html;
}

document.getElementById('calPrev').addEventListener('click', () => {
    calCurrentDate.setMonth(calCurrentDate.getMonth() - 1);
    generarCalendario();
});

document.getElementById('calNext').addEventListener('click', () => {
    calCurrentDate.setMonth(calCurrentDate.getMonth() + 1);
    generarCalendario();
});

function seleccionarFechaCalendario(fecha) {
    document.getElementById('filterFecha').value = fecha;
    cambiarSeccion('reservas');
    cargarReservas();
}

// ============================================
// GRÁFICOS
// ============================================
function inicializarGraficos() {
    // Gráfico semanal
    const ctxSemanal = document.getElementById('chartSemanal').getContext('2d');
    new Chart(ctxSemanal, {
        type: 'bar',
        data: {
            labels: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'],
            datasets: [{
                label: 'Reservas',
                data: [5, 8, 6, 7, 9, 12, 3],
                backgroundColor: 'rgba(233, 30, 99, 0.7)',
                borderColor: 'rgba(233, 30, 99, 1)',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            plugins: { legend: { display: false } }
        }
    });

    // Gráfico de servicios
    const ctxServicios = document.getElementById('chartServicios').getContext('2d');
    new Chart(ctxServicios, {
        type: 'doughnut',
        data: {
            labels: Object.values(NOMBRES_SERVICIOS),
            datasets: [{
                data: [25, 35, 20, 10, 5, 3, 1, 1],
                backgroundColor: [
                    '#e91e63', '#f06292', '#f8bbd0', '#c2185b',
                    '#ad1457', '#880e4f', '#ff4081', '#ff80ab'
                ]
            }]
        },
        options: {
            responsive: true,
            plugins: {
                legend: { position: 'right', labels: { boxWidth: 12 } }
            }
        }
    });

    // Gráfico de ingresos
    const ctxIngresos = document.getElementById('chartIngresos').getContext('2d');
    new Chart(ctxIngresos, {
        type: 'line',
        data: {
            labels: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun'],
            datasets: [{
                label: 'Ingresos (€)',
                data: [1200, 1500, 1800, 1650, 2100, 2300],
                borderColor: '#4caf50',
                backgroundColor: 'rgba(76, 175, 80, 0.1)',
                fill: true,
                tension: 0.4
            }]
        },
        options: {
            responsive: true,
            plugins: { legend: { display: false } }
        }
    });

    // Gráfico de cancelación
    const ctxCancelacion = document.getElementById('chartCancelacion').getContext('2d');
    new Chart(ctxCancelacion, {
        type: 'pie',
        data: {
            labels: ['Completadas', 'Canceladas'],
            datasets: [{
                data: [85, 15],
                backgroundColor: ['#4caf50', '#f44336']
            }]
        },
        options: {
            responsive: true
        }
    });
}

// ============================================
// MODAL - NUEVA RESERVA
// ============================================
function abrirModal() {
    document.getElementById('modalReserva').hidden = false;
    document.getElementById('manualFecha').value = document.getElementById('filterFecha').value || new Date().toISOString().split('T')[0];
    cargarHorasModal();
}

function cerrarModal() {
    document.getElementById('modalReserva').hidden = true;
    document.getElementById('formNuevaReserva').reset();
}

function cargarHorasModal() {
    const select = document.getElementById('manualHora');
    const horas = [
        '10:00', '10:30', '11:00', '11:30', '12:00', '12:30',
        '13:00', '13:30', '14:00', '14:30', '15:00', '15:30',
        '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30'
    ];

    select.innerHTML = horas.map(h => `<option value="${h}">${h}</option>`).join('');
}

function crearReservaManual(e) {
    e.preventDefault();

    const nuevaReserva = {
        id: String(Date.now()),
        nombre: document.getElementById('manualNombre').value.trim(),
        telefono: document.getElementById('manualTelefono').value.trim(),
        servicio: document.getElementById('manualServicio').value,
        fecha: document.getElementById('manualFecha').value,
        hora: document.getElementById('manualHora').value,
        estado: 'confirmada',
        notas: document.getElementById('manualNotas').value.trim(),
        creado_en: new Date().toISOString()
    };

    reservas.push(nuevaReserva);
    cerrarModal();
    cargarReservas();
    generarCalendario();
    mostrarNotificacion('Reserva creada correctamente', 'success');
}

// ============================================
// CONFIGURACIÓN - PRECIOS
// ============================================
function cargarConfiguracionPrecios() {
    const container = document.getElementById('preciosForm');

    container.innerHTML = Object.entries(PRECIOS_SERVICIOS).map(([key, precio]) => `
        <div class="form-row">
            <label>${NOMBRES_SERVICIOS[key]}:</label>
            <input type="number" id="precio_${key}" value="${precio}" min="0" step="0.5">
            <span>€</span>
        </div>
    `).join('');
}

function guardarPrecios() {
    Object.keys(PRECIOS_SERVICIOS).forEach(key => {
        const input = document.getElementById(`precio_${key}`);
        if (input) {
            PRECIOS_SERVICIOS[key] = parseFloat(input.value) || 0;
        }
    });
    mostrarNotificacion('Precios actualizados', 'success');
}

function guardarConfiguracion() {
    mostrarNotificacion('Configuración guardada', 'success');
}

function guardarNotificaciones() {
    mostrarNotificacion('Notificaciones configuradas', 'success');
}

// ============================================
// UTILIDADES
// ============================================
function formatearFecha(fechaStr) {
    const fecha = new Date(fechaStr + 'T00:00:00');
    const opciones = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    return fecha.toLocaleDateString('es-ES', opciones);
}

function escaparHTML(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function mostrarNotificacion(mensaje, tipo) {
    const notif = document.createElement('div');
    notif.className = `notificacion notificacion-${tipo}`;
    notif.textContent = mensaje;
    notif.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 15px 25px;
        border-radius: 8px;
        color: white;
        font-weight: 500;
        z-index: 9999;
        animation: slideIn 0.3s ease;
        background: ${tipo === 'success' ? '#4caf50' : tipo === 'error' ? '#f44336' : '#2196f3'};
    `;

    document.body.appendChild(notif);

    setTimeout(() => {
        notif.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => notif.remove(), 300);
    }, 3000);
}

// Cerrar modal al hacer clic fuera
document.getElementById('modalReserva').addEventListener('click', (e) => {
    if (e.target.id === 'modalReserva') cerrarModal();
});
