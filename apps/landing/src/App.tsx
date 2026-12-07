import { Link, Route, Routes } from 'react-router-dom'

const APP_URL = 'https://reservaya.app'
const WHATSAPP_SUPPORT = 'https://wa.me/5350000000?text=Hola%2C%20quiero%20informaci%C3%B3n%20sobre%20ReservaYa'

const PROBLEMS = [
  'Pierdes reservas porque no puedes responder WhatsApp a tiempo',
  'Tienes doble reserva y no te enteras hasta que llega el cliente',
  'No sabes cuánto facturaste el mes pasado',
  'Los apagones te dejan sin agenda',
]

const FEATURES = [
  { icon: '📅', title: 'Agenda diaria, semanal y mensual', text: 'Vista completa de tus citas con arrastrar y soltar.' },
  { icon: '👥', title: 'Multi-empleado con colores', text: 'Cada barbero o estilista con su columna y su color.' },
  { icon: '🔗', title: 'Página pública con QR', text: 'Tus clientes reservan solos escaneando el QR de tu local.' },
  { icon: '💬', title: 'Recordatorios por WhatsApp', text: 'Enlace directo para confirmar citas con un toque.' },
  { icon: '🔌', title: 'Funciona offline', text: 'Sin corriente o sin internet, tu agenda sigue funcionando.' },
  { icon: '📊', title: 'Reportes de ingresos y no-shows', text: 'Cuánto facturaste y quiénes no asistieron, en un clic.' },
  { icon: '🏪', title: 'Multi-sucursal (PRO)', text: 'Gestiona varios locales desde una sola cuenta.' },
]

const STEPS = [
  { n: '1', title: 'Regístrate', text: 'Crea tu cuenta en 2 minutos, sin tarjeta ni descargas.' },
  { n: '2', title: 'Configura tus servicios', text: 'Horarios, empleados y precios con nuestro asistente.' },
  { n: '3', title: 'Comparte tu QR', text: 'Imprímelo y pégalo en el local: tus clientes reservan solos.' },
]

const TESTIMONIALS = [
  {
    quote: 'Desde que puse el QR en la puerta, el teléfono no para de sonar pero para confirmar citas que ya están en la agenda.',
    author: 'Yunior R.',
    role: 'Barbería El Corte, Centro Habana',
  },
  {
    quote: 'Con los apagones seguía trabajando con la agenda en el teléfono. Cuando volvió la luz, todo se sincronizó solo.',
    author: 'Marta L.',
    role: 'Salón de belleza, Vedado',
  },
  {
    quote: 'Al final del mes ya sé exactamente cuánto facturé y cuántos clientes no asistieron.',
    author: 'Dr. Ernesto P.',
    role: 'Consultorio odontológico, Playa',
  },
]

const FAQS = [
  { q: '¿Funciona sin internet?', a: 'Sí. ReservaYa es offline-first: la agenda se guarda en tu dispositivo y sincroniza automáticamente cuando vuelve la conexión.' },
  { q: '¿Puedo cobrar?', a: 'Sí. Registras cada pago (efectivo o transferencia) por cita y ves el total facturado en reportes.' },
  { q: '¿Cuánto cuesta?', a: 'Desde $0: el plan Free incluye 1 empleado y 30 citas al mes. Pro cuesta 500 CUP o $5 USD al mes.' },
  { q: '¿Cómo pago?', a: 'Con Transfermóvil, EnZona o en efectivo. Escríbenos por WhatsApp y activamos tu plan en minutos.' },
  { q: '¿Mis datos están seguros?', a: 'Sí. Cada negocio ve únicamente sus propios datos, con autenticación por token y copia de seguridad diaria.' },
]

function Mockup() {
  return (
    <div className="mockup" aria-hidden="true">
      <div className="mockup-header">
        <span>Barbería Demo</span>
        <span className="mockup-badge">PRO</span>
      </div>
      <div className="mockup-grid">
        {['Carlos', 'Ana', 'Luis'].map((name, i) => (
          <div key={name} className="mockup-col">
            <div className={`mockup-col-head tone-${i}`}>{name}</div>
            <div className={`mockup-slot tone-${i}`} style={{ gridRow: '1 / 3' }}>09:00 · Corte</div>
            <div className="mockup-slot free" style={{ gridRow: '3 / 5' }}>Libre</div>
            <div className={`mockup-slot tone-${i}`} style={{ gridRow: '5 / 7' }}>11:00 · Barba</div>
            <div className="mockup-slot free" style={{ gridRow: '7 / 9' }}>Libre</div>
          </div>
        ))}
      </div>
      <div className="mockup-footer">Sin conexión · 2 pendientes por sincronizar</div>
    </div>
  )
}

function WhatsAppFloat() {
  return (
    <a
      className="wa-float"
      href={WHATSAPP_SUPPORT}
      target="_blank"
      rel="noreferrer"
      aria-label="Escríbenos por WhatsApp"
    >
      <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true">
        <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.2 14.2c-.2.6-1.2 1.1-1.7 1.2-.5 0-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5s.8 1.9.8 2c.1.2.1.3 0 .5l-.4.6c-.1.2-.3.4-.1.7.2.3.8 1.3 1.7 2.1 1.2 1.1 2.2 1.4 2.5 1.5.3.2.5.1.7-.1l.9-1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.5.3.1.1.1.6-.1 1.2Z" />
      </svg>
    </a>
  )
}

function LandingPage() {
  return (
    <>
      <header className="nav">
        <span className="logo">Reserva<span>Ya</span></span>
        <nav className="nav-links">
          <a href="#funciones">Funciones</a>
          <a href="#precios">Precios</a>
          <a href="#faq">FAQ</a>
          <Link to="/login" className="btn btn-outline">Entrar</Link>
          <Link to="/register" className="btn btn-primary">Probar gratis</Link>
        </nav>
      </header>

      <main>
        <section className="hero">
          <div className="hero-text">
            <h1>La agenda que funciona aunque se vaya la corriente</h1>
            <p className="sub">
              ReservaYa gestiona las citas de tu barbería, salón o consultorio. Offline-first,
              multi-empleado, con página pública de reservas y recordatorios por WhatsApp.
            </p>
            <div className="hero-cta">
              <Link to="/register" className="btn btn-primary btn-lg">Probar gratis</Link>
              <a href="#como-funciona" className="btn btn-outline btn-lg">Ver demo</a>
            </div>
            <p className="hero-note">Plan Free para siempre · Sin tarjeta · Listo en 2 minutos</p>
          </div>
          <Mockup />
        </section>

        <section className="section" id="problemas">
          <h2>¿Te suena familiar?</h2>
          <div className="grid-2">
            {PROBLEMS.map((problem) => (
              <div key={problem} className="card problem">
                <span className="x">✕</span>
                <p>{problem}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="section alt" id="funciones">
          <h2>Todo lo que necesitas, nada que no</h2>
          <div className="grid-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="card feature">
                <span className="feature-icon">{f.icon}</span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="section" id="precios">
          <h2>Precios claros, en CUP y USD</h2>
          <div className="grid-3">
            <div className="card price">
              <h3>Free</h3>
              <p className="price-value">$0</p>
              <ul>
                <li>1 empleado</li>
                <li>30 citas al mes</li>
                <li>Página pública con QR</li>
                <li>Funciona offline</li>
              </ul>
              <Link to="/register" className="btn btn-outline btn-block">Empezar gratis</Link>
            </div>
            <div className="card price featured">
              <p className="ribbon">Más popular</p>
              <h3>Pro</h3>
              <p className="price-value">500 CUP <span>/ $5 USD al mes</span></p>
              <ul>
                <li>Empleados ilimitados</li>
                <li>Reportes de ingresos y no-shows</li>
                <li>Exportar a CSV</li>
                <li>Soporte por WhatsApp</li>
              </ul>
              <a className="btn btn-primary btn-block" href={WHATSAPP_SUPPORT} target="_blank" rel="noreferrer">Activar Pro</a>
            </div>
            <div className="card price">
              <h3>Enterprise</h3>
              <p className="price-value">Contactar</p>
              <ul>
                <li>Multi-sucursal</li>
                <li>Soporte dedicado</li>
                <li>Configuración a medida</li>
              </ul>
              <a className="btn btn-outline btn-block" href={WHATSAPP_SUPPORT} target="_blank" rel="noreferrer">Hablar con ventas</a>
            </div>
          </div>
          <p className="price-note">
            Paga con Transfermóvil, EnZona o en efectivo. Escríbenos por WhatsApp.
          </p>
        </section>

        <section className="section alt" id="como-funciona">
          <h2>Cómo funciona</h2>
          <div className="grid-3">
            {STEPS.map((s) => (
              <div key={s.n} className="card step">
                <span className="step-n">{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="section" id="testimonios">
          <h2>Negocios que ya reservan mejor</h2>
          <div className="grid-3">
            {TESTIMONIALS.map((t) => (
              <blockquote key={t.author} className="card quote">
                <p>“{t.quote}”</p>
                <footer>
                  <strong>{t.author}</strong>
                  <span>{t.role}</span>
                </footer>
              </blockquote>
            ))}
          </div>
        </section>

        <section className="section alt" id="faq">
          <h2>Preguntas frecuentes</h2>
          <div className="faq-list">
            {FAQS.map((f) => (
              <details key={f.q} className="faq">
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="cta-final">
          <h2>Empieza hoy, gratis</h2>
          <p>Tu próxima cita puede reservarse sola.</p>
          <Link to="/register" className="btn btn-primary btn-lg">Probar gratis</Link>
        </section>
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <span className="logo">Reserva<span>Ya</span></span>
          <nav>
            <a href={WHATSAPP_SUPPORT} target="_blank" rel="noreferrer">Soporte por WhatsApp</a>
            <Link to="/login">Entrar</Link>
            <Link to="/register">Crear cuenta</Link>
            <a href={`${APP_URL}/terminos`}>Términos</a>
            <a href={`${APP_URL}/privacidad`}>Privacidad</a>
          </nav>
          <p>© {new Date().getFullYear()} ReservaYa. Hecho en Cuba 🇨🇺</p>
        </div>
      </footer>

      <WhatsAppFloat />
    </>
  )
}

function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="legal">
      <header className="nav">
        <Link to="/" className="logo">Reserva<span>Ya</span></Link>
      </header>
      <main className="legal-body">
        <h1>{title}</h1>
        {children}
        <p><Link to="/">← Volver al inicio</Link></p>
      </main>
    </div>
  )
}

function TermsPage() {
  return (
    <LegalPage title="Términos de servicio">
      <p>ReservaYa es un servicio de agenda para negocios de servicios en Cuba.</p>
      <ul>
        <li>El plan Free es gratuito e ilimitado en el tiempo con los límites publicados.</li>
        <li>El plan Pro se factura por adelantado (500 CUP o $5 USD mensuales) vía Transfermóvil, EnZona o efectivo.</li>
        <li>El servicio se ofrece "tal cual"; hacemos copia de seguridad diaria pero el negocio es responsable de sus datos.</li>
        <li>Se puede cancelar en cualquier momento escribiendo al soporte por WhatsApp.</li>
      </ul>
      <p>Última actualización: diciembre 2026.</p>
    </LegalPage>
  )
}

function PrivacyPage() {
  return (
    <LegalPage title="Política de privacidad">
      <p>Tus datos son tuyos. En ReservaYa:</p>
      <ul>
        <li>Solo el negocio accede a sus propios clientes, citas y reportes (aislamiento por negocio verificado con tests).</li>
        <li>Las contraseñas se guardan cifradas (bcrypt) y los tokens de sesión hasheados.</li>
        <li>La página pública de reservas solo muestra nombre del negocio, servicios, empleados y disponibilidad.</li>
        <li>No vendemos ni compartimos datos con terceros. La página de reservas es servida por ReservaYa, sin rastreadores.</li>
        <li>Los datos se hospedan en nuestro VPS con copia de seguridad diaria cifrada en tránsito.</li>
      </ul>
      <p>Para eliminar tu cuenta y tus datos, escribe al soporte por WhatsApp. Última actualización: diciembre 2026.</p>
    </LegalPage>
  )
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/terminos" element={<TermsPage />} />
      <Route path="/privacidad" element={<PrivacyPage />} />
      <Route path="*" element={<LandingPage />} />
    </Routes>
  )
}
