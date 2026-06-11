-- ============================================
-- ESQUEMA DE BASE DE DATOS - SISTEMA DE RESERVAS
-- PostgreSQL (Supabase)
-- Seguridad: RLS, índices, constraints
-- ============================================

-- ============================================
-- TABLA: RESERVAS
-- ============================================
CREATE TABLE IF NOT EXISTS public.reservas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre VARCHAR(100) NOT NULL,
    telefono VARCHAR(20) NOT NULL,
    email VARCHAR(255),
    servicio VARCHAR(50) NOT NULL,
    fecha DATE NOT NULL,
    hora TIME NOT NULL,
    estado VARCHAR(20) NOT NULL DEFAULT 'pendiente',
    notas TEXT,

    -- Metadatos de seguridad
    ip_address INET,
    user_agent VARCHAR(255),

    -- Timestamps
    creado_en TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),

    -- Constraints
    CONSTRAINT chk_estado CHECK (estado IN ('pendiente', 'confirmada', 'completada', 'cancelada')),
    CONSTRAINT chk_servicio CHECK (servicio IN (
        'manicura_basica', 'manicura_semi', 'manicura_gel',
        'pedicura_basica', 'pedicura_semi', 'pedicura_gel',
        'combo_mani_pedi', 'nail_art', 'retirado'
    )),
    CONSTRAINT chk_fecha_futura CHECK (fecha >= CURRENT_DATE),
    CONSTRAINT chk_hora CHECK (hora >= '10:00'::TIME AND hora <= '20:00'::TIME)
);

-- ============================================
-- ÍNDICES PARA RENDIMIENTO
-- ============================================
CREATE INDEX idx_reservas_fecha ON public.reservas(fecha);
CREATE INDEX idx_reservas_estado ON public.reservas(estado);
CREATE INDEX idx_reservas_fecha_hora ON public.reservas(fecha, hora);
CREATE INDEX idx_reservas_telefono ON public.reservas(telefono);
CREATE INDEX idx_reservas_creado ON public.reservas(creado_en DESC);

-- Índice compuesto para búsquedas comunes del admin
CREATE INDEX idx_reservas_admin ON public.reservas(fecha DESC, hora ASC, estado);

-- ============================================
-- TRIGGER: ACTUALIZAR updated_at
-- ============================================
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_reservas_updated_at
    BEFORE UPDATE ON public.reservas
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================
-- TABLA: CONFIGURACIÓN DEL NEGOCIO
-- ============================================
CREATE TABLE IF NOT EXISTS public.configuracion (
    id SERIAL PRIMARY KEY,
    clave VARCHAR(100) UNIQUE NOT NULL,
    valor TEXT NOT NULL,
    descripcion TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Valores por defecto
INSERT INTO public.configuracion (clave, valor, descripcion) VALUES
    ('horario_apertura', '10:00', 'Hora de apertura del salón'),
    ('horario_cierre', '20:00', 'Hora de cierre del salón'),
    ('duracion_cita', '30', 'Duración estándar de una cita en minutos'),
    ('dias_antelacion_max', '90', 'Máximo de días para reservar'),
    ('recordatorio_horas', '24', 'Horas antes para enviar recordatorio'),
    ('max_reservas_por_telefono', '2', 'Máximo reservas por teléfono por día')
ON CONFLICT (clave) DO NOTHING;

-- ============================================
-- TABLA: PRECIOS DE SERVICIOS
-- ============================================
CREATE TABLE IF NOT EXISTS public.precios_servicios (
    servicio VARCHAR(50) PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    precio DECIMAL(6,2) NOT NULL,
    duracion_minutos INTEGER NOT NULL DEFAULT 30,
    activo BOOLEAN DEFAULT TRUE
);

INSERT INTO public.precios_servicios (servicio, nombre, precio, duracion_minutos) VALUES
    ('manicura_basica', 'Manicura Básica', 15.00, 30),
    ('manicura_semi', 'Manicura Semipermanente', 25.00, 45),
    ('manicura_gel', 'Manicura en Gel', 30.00, 60),
    ('pedicura_basica', 'Pedicura Básica', 20.00, 45),
    ('pedicura_semi', 'Pedicura Semipermanente', 30.00, 60),
    ('combo_mani_pedi', 'Combo Mani + Pedi', 40.00, 75),
    ('nail_art', 'Nail Art / Decoración', 10.00, 15),
    ('retirado', 'Retirado de Producto', 10.00, 20)
ON CONFLICT (servicio) DO NOTHING;

-- ============================================
-- TABLA: LOGS DE AUDITORÍA
-- ============================================
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tabla VARCHAR(50) NOT NULL,
    registro_id UUID,
    accion VARCHAR(20) NOT NULL,
    datos_anteriores JSONB,
    datos_nuevos JSONB,
    usuario_id UUID,
    ip_address INET,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_tabla ON public.audit_logs(tabla, created_at DESC);
CREATE INDEX idx_audit_logs_registro ON public.audit_logs(registro_id);

-- Trigger de auditoría para reservas
CREATE OR REPLACE FUNCTION public.audit_reservas()
RETURNS TRIGGER AS $$
BEGIN
    IF (TG_OP = 'DELETE') THEN
        INSERT INTO public.audit_logs (tabla, registro_id, accion, datos_anteriores, usuario_id)
        VALUES ('reservas', OLD.id, 'DELETE', row_to_json(OLD), auth.uid());
        RETURN OLD;
    ELSIF (TG_OP = 'UPDATE') THEN
        INSERT INTO public.audit_logs (tabla, registro_id, accion, datos_anteriores, datos_nuevos, usuario_id)
        VALUES ('reservas', NEW.id, 'UPDATE', row_to_json(OLD), row_to_json(NEW), auth.uid());
        RETURN NEW;
    ELSIF (TG_OP = 'INSERT') THEN
        INSERT INTO public.audit_logs (tabla, registro_id, accion, datos_nuevos, usuario_id)
        VALUES ('reservas', NEW.id, 'INSERT', row_to_json(NEW), auth.uid());
        RETURN NEW;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER audit_reservas_trigger
    AFTER INSERT OR UPDATE OR DELETE ON public.reservas
    FOR EACH ROW EXECUTE FUNCTION public.audit_reservas();

-- ============================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================

-- Habilitar RLS en todas las tablas
ALTER TABLE public.reservas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.configuracion ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.precios_servicios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Política: Cualquiera puede crear reservas (anónimo)
CREATE POLICY "Allow anonymous insert" ON public.reservas
    FOR INSERT TO anon
    WITH CHECK (true);

-- Política: Solo admins pueden ver/modificar todas las reservas
CREATE POLICY "Allow admin full access" ON public.reservas
    FOR ALL TO authenticated
    USING (auth.jwt() ->> 'role' = 'admin')
    WITH CHECK (auth.jwt() ->> 'role' = 'admin');

-- Política: Configuración solo editable por admin
CREATE POLICY "Allow admin config" ON public.configuracion
    FOR ALL TO authenticated
    USING (auth.jwt() ->> 'role' = 'admin')
    WITH CHECK (auth.jwt() ->> 'role' = 'admin');

-- Política: Precios visibles para todos, solo admin edita
CREATE POLICY "Allow read precios" ON public.precios_servicios
    FOR SELECT TO anon, authenticated
    USING (true);

CREATE POLICY "Allow admin edit precios" ON public.precios_servicios
    FOR ALL TO authenticated
    USING (auth.jwt() ->> 'role' = 'admin')
    WITH CHECK (auth.jwt() ->> 'role' = 'admin');

-- Política: Logs solo para admin
CREATE POLICY "Allow admin audit" ON public.audit_logs
    FOR ALL TO authenticated
    USING (auth.jwt() ->> 'role' = 'admin')
    WITH CHECK (auth.jwt() ->> 'role' = 'admin');

-- ============================================
-- FUNCIÓN: VERIFICAR DISPONIBILIDAD
-- ============================================
CREATE OR REPLACE FUNCTION public.verificar_disponibilidad(
    p_fecha DATE,
    p_hora TIME
) RETURNS BOOLEAN AS $$
DECLARE
    existe BOOLEAN;
BEGIN
    SELECT EXISTS(
        SELECT 1 FROM public.reservas
        WHERE fecha = p_fecha
        AND hora = p_hora
        AND estado != 'cancelada'
    ) INTO existe;

    RETURN NOT existe;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- FUNCIÓN: OBTENER HORARIOS DISPONIBLES
-- ============================================
CREATE OR REPLACE FUNCTION public.horarios_disponibles(
    p_fecha DATE
) RETURNS TABLE(hora TIME) AS $$
DECLARE
    hora_inicio TIME;
    hora_fin TIME;
    intervalo INTERVAL := '30 minutes';
BEGIN
    -- Obtener configuración
    SELECT valor::TIME INTO hora_inicio FROM public.configuracion WHERE clave = 'horario_apertura';
    SELECT valor::TIME INTO hora_fin FROM public.configuracion WHERE clave = 'horario_cierre';

    RETURN QUERY
    WITH horarios AS (
        SELECT generate_series(hora_inicio, hora_fin - intervalo, intervalo)::TIME AS h
    )
    SELECT h.hora
    FROM horarios h
    WHERE NOT EXISTS (
        SELECT 1 FROM public.reservas r
        WHERE r.fecha = p_fecha
        AND r.hora = h.hora
        AND r.estado != 'cancelada'
    )
    ORDER BY h.hora;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- FUNCIÓN: ESTADÍSTICAS DEL DÍA
-- ============================================
CREATE OR REPLACE FUNCTION public.estadisticas_dia(
    p_fecha DATE DEFAULT CURRENT_DATE
) RETURNS TABLE(
    total BIGINT,
    pendientes BIGINT,
    confirmadas BIGINT,
    completadas BIGINT,
    canceladas BIGINT,
    ingresos_estimados DECIMAL
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        COUNT(*)::BIGINT AS total,
        COUNT(*) FILTER (WHERE estado = 'pendiente')::BIGINT AS pendientes,
        COUNT(*) FILTER (WHERE estado = 'confirmada')::BIGINT AS confirmadas,
        COUNT(*) FILTER (WHERE estado = 'completada')::BIGINT AS completadas,
        COUNT(*) FILTER (WHERE estado = 'cancelada')::BIGINT AS canceladas,
        COALESCE(SUM(p.precio) FILTER (WHERE r.estado != 'cancelada'), 0)::DECIMAL AS ingresos_estimados
    FROM public.reservas r
    LEFT JOIN public.precios_servicios p ON r.servicio = p.servicio
    WHERE r.fecha = p_fecha;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- FUNCIÓN: AUTO-HABILITAR RLS EN NUEVAS TABLAS
-- ============================================
CREATE OR REPLACE FUNCTION public.auto_enable_rls()
RETURNS EVENT_TRIGGER AS $$
DECLARE
    cmd RECORD;
BEGIN
    FOR cmd IN
        SELECT * FROM pg_event_trigger_ddl_commands()
        WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS')
        AND schema_name = 'public'
    LOOP
        EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', cmd.object_identity);
    END LOOP;
END;
$$ LANGUAGE plpgsql;

CREATE EVENT TRIGGER auto_enable_rls_trigger
    ON ddl_command_end
    WHEN TAG IN ('CREATE TABLE', 'CREATE TABLE AS')
    EXECUTE FUNCTION public.auto_enable_rls();

-- ============================================
-- COMENTARIOS DE DOCUMENTACIÓN
-- ============================================
COMMENT ON TABLE public.reservas IS 'Tabla principal de reservas de citas';
COMMENT ON TABLE public.configuracion IS 'Configuración del negocio';
COMMENT ON TABLE public.precios_servicios IS 'Precios y duración de servicios';
COMMENT ON TABLE public.audit_logs IS 'Logs de auditoría para seguridad';
