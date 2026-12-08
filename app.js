const SUPABASE_URL = "https://vuwqqcfptvlgikjczpqx.supabase.co";
const SUPABASE_KEY = "sb_publishable_7BqYGds7iv0CJtMXn5Zqxg_NmuAz2bh";

// Tablas que se guardan por separado para cada bar (columna "bar")
const TABLAS_POR_BAR = [
    "productos",
    "categorias",
    "ochenta_y_seis",
    "ciento_uno",
    "entradas",
    "facturas",
    "recetas"
];

// Envuelve el cliente: toda lectura/edición/borrado de esas tablas se limita
// al bar actual, y todo lo que se inserta queda marcado con ese bar.
function crearClientePorBar(cliente) {

    function conBar(datos) {

        const bar = barActual();

        if (Array.isArray(datos)) {

            return datos.map(function(d) {

                return Object.assign({ bar: bar }, d);
            });
        }

        return Object.assign({ bar: bar }, datos);
    }

    return new Proxy(cliente, {

        get(destino, prop) {

            if (prop === "from") {

                return function(tabla) {

                    const q = destino.from(tabla);

                    if (TABLAS_POR_BAR.indexOf(tabla) === -1) return q;

                    return {
                        select: function(...a) {
                            return q.select(...a).eq("bar", barActual());
                        },
                        insert: function(datos, ...r) {
                            return q.insert(conBar(datos), ...r);
                        },
                        upsert: function(datos, ...r) {
                            return q.upsert(conBar(datos), ...r);
                        },
                        update: function(...a) {
                            return q.update(...a).eq("bar", barActual());
                        },
                        delete: function(...a) {
                            return q.delete(...a).eq("bar", barActual());
                        }
                    };
                };
            }

            const v = destino[prop];

            return typeof v === "function" ? v.bind(destino) : v;
        }
    });
}

const supabaseClient = crearClientePorBar(
    window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_KEY
    )
);


// ========================================
// EMAILJS (envío de reportes por correo)
// Reemplazá estos 3 valores con los tuyos
// desde el panel de emailjs.com
// ========================================

const EMAILJS_PUBLIC_KEY = "c0x871xfoRP37AgYL";
const EMAILJS_SERVICE_ID = "service_6fnyifi";
const EMAILJS_TEMPLATE_ID = "template_5jrtc14";

if (window.emailjs) {

    emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY });
}


// ========================================
// ELEMENTOS GENERALES
// ========================================

const loginForm = document.getElementById("login-form");
const logoutBtn = document.getElementById("logout-btn");


// ========================================
// ESTACIÓN (Barra o Cocina) EN EL LOGIN
// El cargo de la cuenta (perfiles.rol) es lo que manda:
// si no coincide con la estación elegida, no entra.
// ========================================

let estacionElegida = "barra";

document.querySelectorAll(".estacion-tab").forEach(function(boton) {

    boton.addEventListener("click", function() {

        estacionElegida = boton.dataset.estacion;

        document.querySelectorAll(".estacion-tab").forEach(function(b) {

            b.classList.toggle("active", b === boton);

        });
    });
});

function cargoCorrespondeAEstacion(rol) {

    // Master y admin pueden entrar por cualquier estación
    if (rol === "master" || rol === "admin") {

        return true;
    }

    const sufijo = barActual() === "babilonia" ? "_babilonia" : "";

    return rol === estacionElegida + sufijo;
}


// ========================================
// LOGIN
// ========================================

if (loginForm) {

    loginForm.addEventListener("submit", async function(event) {

        event.preventDefault();

        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;
        const mensaje = document.getElementById("mensaje");

        mensaje.textContent = "Ingresando...";

        const { data: datosLogin, error } =
            await supabaseClient.auth.signInWithPassword({
                email: email,
                password: password
            });

        if (error) {

            console.error("Error de login:", error);

            mensaje.textContent =
                "Correo o contraseña incorrectos.";

            return;
        }

        const cargo =
            await obtenerCargo(datosLogin.user.id);

        if (cargo.error || !cargo.rol) {

            await supabaseClient.auth.signOut();

            mensaje.textContent =
                cargo.error
                    ? "No se pudo verificar tu cargo. Intenta de nuevo."
                    : "Tu cuenta aún no tiene un cargo asignado. " +
                      "Pídele al encargado principal que te lo asigne.";

            return;
        }

        if (!cargoCorrespondeAEstacion(cargo.rol)) {

            await supabaseClient.auth.signOut();

            mensaje.textContent =
                "Esta cuenta no tiene cargo de " +
                (estacionElegida === "cocina" ? "Cocina" : "Barra") +
                " en este bar. Entra por el login que le corresponde.";

            return;
        }

        mensaje.textContent =
            "¡Inicio de sesión correcto!";

        setTimeout(function() {

            window.location.href = "dashboard.html";

        }, 500);
    });
}


// ========================================
// CARGO (ROL) DEL USUARIO
// ========================================

let rolUsuario = null;


async function obtenerCargo(userId) {

    const { data, error } =
        await supabaseClient
            .from("perfiles")
            .select("rol")
            .eq("id", userId)
            .maybeSingle();

    if (error) {

        console.error(
            "Error obteniendo el cargo:",
            error
        );

        return { rol: null, error: error };
    }

    return {
        rol: data ? data.rol : null,
        error: null
    };
}


function esMaster() {

    return rolUsuario === "master";
}


function esRestringido() {

    return (
        rolUsuario === "cocina" ||
        rolUsuario === "barra" ||
        rolUsuario === "cocina_babilonia" ||
        rolUsuario === "barra_babilonia"
    );
}


// Crear una categoría nueva en la estación de quien la crea
const btnNuevaCategoria =
    document.getElementById("btn-nueva-categoria");

if (btnNuevaCategoria) {

    btnNuevaCategoria.addEventListener("click", async function() {

        const nombre = (
            window.prompt("Nombre de la nueva categoría:") || ""
        ).trim();

        if (!nombre) return;

        const estacionNueva =
            esRestringido()
                ? estacionDelCargo()
                : document.getElementById("producto-estacion").value || null;

        if (!estacionNueva) {

            window.alert("Primero elige Barra o Cocina en Estación.");

            return;
        }

        const { data, error } =
            await supabaseClient
                .from("categorias")
                .insert([{
                    nombre: nombre,
                    activo: true,
                    estacion: estacionNueva
                }])
                .select("id")
                .single();

        if (error || !data) {

            console.error("Error creando categoría:", error);

            window.alert("No se pudo crear la categoría.");

            return;
        }

        await cargarCategorias();

        document.getElementById("producto-categoria").value = data.id;
    });
}


// Al cambiar la estación del formulario, mostrar sus categorías
const selectorEstacionProducto =
    document.getElementById("producto-estacion");

if (selectorEstacionProducto) {

    selectorEstacionProducto.addEventListener("change", function() {

        cargarCategorias();
    });
}


// Solo barra se limita a actualizar stock; cocina tiene permisos completos
// dentro de su estación (sin la sección de usuarios)
function esSoloStock() {

    return (
        rolUsuario === "barra" ||
        rolUsuario === "barra_babilonia"
    );
}


// Filtro de estación para lecturas: cocina y barra ven solo lo suyo;
// master y admin ven todo (null)
function filtroEstacionLectura() {

    return esRestringido() ? estacionDelCargo() : null;
}


// Cocina: la estación del formulario queda fija en Cocina y el ejemplo
// del nombre cambia; para los demás cargos no cambia nada
function ajustarFormularioProducto() {

    const selectorEstacion = document.getElementById("producto-estacion");
    const campoNombre = document.getElementById("producto-nombre");

    const esCocina = estacionDelCargo() === "cocina";

    if (selectorEstacion) {

        if (esCocina) {

            selectorEstacion.value = "cocina";
        }

        selectorEstacion.disabled = esCocina;
    }

    if (campoNombre) {

        campoNombre.placeholder = esCocina
            ? "Ej: Pan"
            : "Ej: Pisco Mistral";
    }
}


// Solo cocina puede crear productos (siempre en su estación)
function puedeCrearProductos() {

    return (
        rolUsuario === "cocina" ||
        rolUsuario === "cocina_babilonia"
    );
}


// Estación del cargo: "cocina" o "barra" (null si no es restringido)
function estacionDelCargo() {

    if (rolUsuario === "cocina" || rolUsuario === "cocina_babilonia") {
        return "cocina";
    }

    if (rolUsuario === "barra" || rolUsuario === "barra_babilonia") {
        return "barra";
    }

    return null;
}


function puedeVerCostos() {

    return (
        rolUsuario === "master" ||
        rolUsuario === "admin" ||
        rolUsuario === "cocina" ||
        rolUsuario === "cocina_babilonia"
    );
}


function formatoPeso(valor) {

    return "$" + Number(valor || 0).toLocaleString("es-CL");
}


// Devuelve { producto_id: { costo_unitario, precio_venta } }
// Solo master y admin; para otros cargos devuelve {}

async function obtenerCostos() {

    if (!puedeVerCostos()) return {};

    const { data, error } =
        await supabaseClient
            .from("producto_costos")
            .select("producto_id, costo_unitario, precio_venta");

    if (error) {

        console.error(
            "Error cargando costos:",
            error
        );

        return {};
    }

    const mapa = {};

    data.forEach(function(c) {

        mapa[c.producto_id] = c;
    });

    return mapa;
}


async function guardarCostos(productoId) {

    const costo =
        parseFloat(
            document.getElementById("producto-costo").value
        ) || 0;

    const venta =
        parseFloat(
            document.getElementById("producto-venta").value
        ) || 0;

    const { error } =
        await supabaseClient
            .from("producto_costos")
            .upsert(
                {
                    producto_id: productoId,
                    costo_unitario: costo,
                    precio_venta: venta
                },
                { onConflict: "producto_id" }
            );

    if (error) {

        console.error(
            "Error guardando costos:",
            error
        );

        return false;
    }

    return true;
}


// ========================================
// CREAR CUENTA (login-barista.html y login-babilonia.html)
// ========================================

const registroForm =
    document.getElementById("registro-form");

const loginTabs =
    document.querySelectorAll(".login-tab");


if (registroForm && loginForm) {

    loginTabs.forEach(function(tab) {

        tab.addEventListener("click", function() {

            const verRegistro =
                tab.dataset.tab === "registro";

            loginTabs.forEach(function(t) {

                t.classList.toggle("active", t === tab);

            });

            registroForm.classList.toggle(
                "form-oculto",
                !verRegistro
            );

            loginForm.classList.toggle(
                "form-oculto",
                verRegistro
            );
        });
    });


    registroForm.addEventListener(
        "submit",
        async function(event) {

            event.preventDefault();

            const email =
                document.getElementById(
                    "registro-email"
                ).value.trim();

            const password =
                document.getElementById(
                    "registro-password"
                ).value;

            const password2 =
                document.getElementById(
                    "registro-password2"
                ).value;

            const mensaje =
                document.getElementById(
                    "registro-mensaje"
                );

            if (password.length < 6) {

                mensaje.textContent =
                    "La contraseña debe tener al menos 6 caracteres.";

                return;
            }

            if (password !== password2) {

                mensaje.textContent =
                    "Las contraseñas no coinciden.";

                return;
            }

            mensaje.textContent = "Creando cuenta...";

            const { data, error } =
                await supabaseClient.auth.signUp({
                    email: email,
                    password: password
                });

            if (error) {

                console.error(
                    "Error creando cuenta:",
                    error
                );

                mensaje.textContent =
                    /already|registered/i.test(error.message)
                        ? "Ese correo ya está registrado."
                        : "No se pudo crear la cuenta. Intenta de nuevo.";

                return;
            }

            if (
                data.user &&
                data.user.identities &&
                data.user.identities.length === 0
            ) {

                mensaje.textContent =
                    "Ese correo ya está registrado.";

                return;
            }

            // Aún no tiene cargo: no dejamos la sesión abierta
            if (data.session) {

                await supabaseClient.auth.signOut();
            }

            registroForm.reset();

            mensaje.textContent =
                "¡Cuenta creada! Si te llega un correo para confirmarla, " +
                "ábrelo. Después el encargado principal debe asignarte " +
                "un cargo para que puedas entrar.";
        }
    );
}


// Avisos al volver desde el dashboard sin acceso

const avisoLogin =
    new URLSearchParams(window.location.search).get("aviso");

if (avisoLogin && document.getElementById("mensaje")) {

    document.getElementById("mensaje").textContent =
        avisoLogin === "sin-cargo"
            ? "Tu cuenta aún no tiene un cargo asignado. " +
              "Pídele al encargado principal que te lo asigne."
            : "No se pudo verificar tu cargo. Intenta de nuevo.";
}


// ========================================
// PROTEGER DASHBOARD
// ========================================

async function protegerDashboard() {

    const {
        data: { session }
    } = await supabaseClient.auth.getSession();

    if (
        !session &&
        window.location.pathname.includes("dashboard.html")
    ) {

        window.location.href = "index.html";

        return;
    }

    if (
        session &&
        (
            window.location.pathname.endsWith("index.html") ||
            window.location.pathname.endsWith("login-barista.html") ||
            window.location.pathname.endsWith("login-babilonia.html") ||
            window.location.pathname.endsWith("/")
        )
    ) {

        window.location.href = "dashboard.html";

        return;
    }

    if (
        session &&
        window.location.pathname.includes("dashboard.html")
    ) {

        await iniciarPermisos(session.user);
    }
}


// ========================================
// MARCA: LOGO SEGÚN EL BAR
// cocina/barra de Babilonia: siempre Babilonia.
// master/admin: el bar por el que entraron al sistema.
// ========================================

function barActual() {

    if (
        rolUsuario === "cocina_babilonia" ||
        rolUsuario === "barra_babilonia"
    ) {
        return "babilonia";
    }

    if (rolUsuario === "cocina" || rolUsuario === "barra") {
        return "barista";
    }

    try {
        return localStorage.getItem("bar") === "babilonia"
            ? "babilonia"
            : "barista";
    } catch (e) {
        return "barista";
    }
}


function aplicarMarca() {

    const babilonia = barActual() === "babilonia";

    document.body.classList.toggle("bar-babilonia", babilonia);

    if (!babilonia) return;

    document
        .querySelectorAll(
            ".logo-barista, .mobile-logo, .topbar-hero-logo-plano"
        )
        .forEach(function(img) {
            img.src = "imagen/LogoBabilonia.png";
            img.alt = "Babilonia Bar";
        });

    document.title = "Babilonia Bar - Inventario";
}


async function iniciarPermisos(usuario) {

    const cargo = await obtenerCargo(usuario.id);

    if (cargo.error || !cargo.rol) {

        await supabaseClient.auth.signOut();

        window.location.href =
            "login-barista.html?aviso=" +
            (cargo.error ? "error" : "sin-cargo");

        return;
    }

    rolUsuario = cargo.rol;

    document.dispatchEvent(new Event("cargo-listo"));

    aplicarMarca();

    aplicarPermisos();

    actualizarSaludoMovil(usuario);

    actualizarAccionesMovil();

    marcarTabActiva();

    refrescarPizarrasInicio();

    document.body.classList.remove("cargando-rol");

    // La carga inicial se hizo antes de saber el cargo: se repite
    if (!esSoloStock()) {

        cargarProductos();

        actualizarResumen();
    }
}


function abrirSeccion(nombre) {

    menuItems.forEach(function(item) {

        item.classList.toggle(
            "active",
            item.dataset.section === nombre
        );

    });

    Object.values(sections).forEach(function(section) {

        if (section) {

            section.classList.add("section-hidden");
        }

    });

    if (sections[nombre]) {

        sections[nombre].classList.remove("section-hidden");
    }

    if (nombre === "productos") {

        cargarProductos();
        cargarCategorias();
    }
}


function aplicarPermisos() {

    const etiquetas = {
        master: "Master",
        admin: "Admin",
        cocina: "Cocina",
        barra: "Barra",
        cocina_babilonia: "Cocina Babilonia",
        barra_babilonia: "Barra Babilonia"
    };

    const encargado =
        document.querySelector(".encargado");

    if (encargado) {

        encargado.textContent =
            etiquetas[rolUsuario] || "Encargado";
    }

    const menuUsuarios =
        document.getElementById("menu-usuarios");

    if (menuUsuarios && (esMaster() || rolUsuario === "admin")) {

        menuUsuarios.style.display = "";
    }

    if (puedeVerCostos()) {

        const camposCostos =
            document.getElementById("campos-costos");

        if (camposCostos) camposCostos.style.display = "";

        const cardValor =
            document.getElementById("card-valor-inventario");

        if (cardValor) cardValor.style.display = "";

        const cardVenta =
            document.getElementById("card-valor-venta");

        if (cardVenta) cardVenta.style.display = "";
    }

    if (!esSoloStock()) return;


    // Cocina y barra: Productos (stock actual), Recetario, Reportes y 86 (botón flotante)

    document.body.classList.add("cargo-restringido");

    menuItems.forEach(function(item) {

        const permitido =
            item.id === "menu-productos" ||
            item.dataset.section === "recetario" ||
            item.dataset.section === "reportes";

        if (!permitido) {

            item.style.display = "none";
        }
    });

    const ocultar = [
        "btn-enviar-reporte",
        "detalle-desactivar-btn",
        "detalle-prioridad-btn"
    ];

    if (!puedeCrearProductos()) {

        ocultar.push("btn-nuevo-producto");
    }

    ocultar.forEach(function(id) {

        const el = document.getElementById(id);

        if (el) {

            el.style.display = "none";
        }
    });

    const btnDetalleEditar =
        document.getElementById("detalle-editar-btn");

    if (btnDetalleEditar) {

        btnDetalleEditar.textContent = "Actualizar stock";
    }

    abrirSeccion("productos");
}


protegerDashboard();


// ========================================
// CERRAR SESIÓN
// ========================================

if (logoutBtn) {

    logoutBtn.addEventListener("click", async function() {

        const { error } =
            await supabaseClient.auth.signOut();

        if (error) {

            console.error(
                "Error al cerrar sesión:",
                error
            );

            alert("No se pudo cerrar la sesión.");

            return;
        }

        window.location.href = "index.html";
    });
}


// ========================================
// NAVEGACIÓN
// ========================================

const menuItems =
    document.querySelectorAll(".menu-item");

const sections = {

    inicio:
        document.getElementById("section-inicio"),


    usuarios:
        document.getElementById("section-usuarios"),

    productos:
        document.getElementById("section-productos"),

    entradas:
        document.getElementById("section-entradas"),


    facturas:
        document.getElementById("section-facturas"),

    reportes:
        document.getElementById("section-reportes")
};


menuItems.forEach(function(button) {

    button.addEventListener("click", function() {

        const sectionName =
            button.dataset.section;

        // El recetario se abre como ventana flotante sobre la pantalla
        if (sectionName === "recetario") {

            abrirRecetario();

            return;
        }

        menuItems.forEach(function(item) {

            item.classList.remove("active");

        });

        button.classList.add("active");


        Object.values(sections).forEach(function(section) {

            if (section) {

                section.classList.add("section-hidden");

            }

        });


        if (sections[sectionName]) {

            sections[sectionName]
                .classList.remove("section-hidden");

        }


        if (sectionName === "productos") {

            cargarProductos();
            cargarCategorias();

        }




        if (sectionName === "usuarios") {

            cargarUsuarios();

        }


        if (sectionName === "facturas") {

            cargarFacturas();

        }


        if (sectionName === "reportes") {

            cargarReportes();

        }


        if (sectionName === "entradas") {

            cargarEntradas();
            cargarProductosParaEntrada();

        }

    });

});


// ========================================
// PRODUCTOS
// ========================================

const btnNuevoProducto =
    document.getElementById("btn-nuevo-producto");

const modalProducto =
    document.getElementById("modal-producto");

const productoForm =
    document.getElementById("producto-form");


function mensajeErrorProducto(error, porDefecto) {

    if (error && error.code === "23505") {

        return "Ese código de barras ya está asignado a otro producto.";
    }

    if (error && /codigo_barras|ultima_modificacion/.test(error.message || "")) {

        return "Falta ejecutar el SQL nuevo en Supabase (código de barras).";
    }

    return porDefecto;
}


// ========================================
// ABRIR MODAL NUEVO PRODUCTO
// ========================================

if (btnNuevoProducto) {

    btnNuevoProducto.addEventListener(
        "click",
        async function() {

            productoForm.reset();

            ajustarFormularioProducto();

            document.getElementById(
                "producto-ultimo-cambio"
            ).textContent = "";

            document.getElementById(
                "producto-id"
            ).value = "";

            document.querySelector(
                "#modal-producto h2"
            ).textContent = "Nuevo producto";

            document.getElementById(
                "producto-mensaje"
            ).textContent = "";

            modalProducto.classList.remove("hidden");

            await cargarCategorias();

        }
    );
}


// ========================================
// CERRAR MODALES CON data-close
// ========================================

document.querySelectorAll("[data-close]").forEach(function(button) {

    button.addEventListener("click", function() {

        const modalId =
            button.dataset.close;

        const modal =
            document.getElementById(modalId);

        if (modal) {

            modal.classList.add("hidden");

        }

    });

});


// ========================================
// CARGAR CATEGORÍAS
// ========================================

async function cargarCategorias() {

    const select =
        document.getElementById(
            "producto-categoria"
        );

    if (!select) return;


    // Cocina y barra: su estación. Admin/master: la que eligió en el formulario
    const selectorEstacion = document.getElementById("producto-estacion");

    const estacionCategorias =
        esRestringido()
            ? estacionDelCargo()
            : (selectorEstacion && selectorEstacion.value) || null;

    let consultaCategorias =
        supabaseClient
            .from("categorias")
            .select("id, nombre")
            .eq("activo", true);

    if (estacionCategorias) {

        consultaCategorias =
            consultaCategorias.eq("estacion", estacionCategorias);
    }

    const { data, error } =
        await consultaCategorias.order("nombre");


    if (error) {

        console.error(
            "Error cargando categorías:",
            error
        );

        return;
    }


    // Sin categorías para esta estación: crear las básicas
    if (!data.length) {

        const esCocina = estacionCategorias === "cocina";

        const nombresSemilla = esCocina
            ? ["Carnes", "Verduras y frutas", "Lácteos", "Abarrotes", "Panadería"]
            : ["Latas", "Botellas"];

        const { error: errorCrear } =
            await supabaseClient
                .from("categorias")
                .insert(nombresSemilla.map(function(nombre) {

                    return {
                        nombre: nombre,
                        activo: true,
                        estacion: esCocina ? "cocina" : "barra"
                    };
                }));

        if (!errorCrear) {

            return cargarCategorias();
        }

        console.error("No se pudieron crear categorías:", errorCrear);
    }

    select.innerHTML = `
        <option value="">
            Seleccionar categoría
        </option>
    `;


    data.forEach(function(categoria) {

        const option =
            document.createElement("option");

        option.value =
            categoria.id;

        option.textContent =
            categoria.nombre;

        select.appendChild(option);

    });
}


// ========================================
// GUARDAR / ACTUALIZAR PRODUCTO
// ========================================

if (productoForm) {

    productoForm.addEventListener(
        "submit",
        async function(event) {

            event.preventDefault();

            const mensaje =
                document.getElementById(
                    "producto-mensaje"
                );

            const id =
                document.getElementById(
                    "producto-id"
                ).value;

            const nombre =
                document.getElementById(
                    "producto-nombre"
                ).value.trim();

            const categoria =
                document.getElementById(
                    "producto-categoria"
                ).value;

            const unidad =
                document.getElementById(
                    "producto-unidad"
                ).value.trim();

            const stock =
                parseFloat(
                    document.getElementById(
                        "producto-stock"
                    ).value
                ) || 0;

            const minimo =
                parseFloat(
                    document.getElementById(
                        "producto-minimo"
                    ).value
                ) || 0;

            const codigo =
                document.getElementById(
                    "producto-codigo"
                ).value.trim();

            if (esSoloStock() && (id || !puedeCrearProductos())) {

                if (!id) {

                    mensaje.textContent =
                        "Tu cargo no puede crear productos.";

                    return;
                }

                mensaje.textContent =
                    "Actualizando stock...";

                const { error: errorStock } =
                    await supabaseClient
                        .from("productos")
                        .update({
                            stock_actual: stock
                        })
                        .eq("id", id);

                if (errorStock) {

                    console.error(
                        "Error actualizando stock:",
                        errorStock
                    );

                    mensaje.textContent =
                        "No se pudo actualizar el stock.";

                    return;
                }

                mensaje.textContent =
                    "¡Stock actualizado!";

                await cargarProductos();

                await actualizarResumen();

                setTimeout(function() {

                    modalProducto
                        .classList
                        .add("hidden");

                }, 700);

                return;
            }


            if (!nombre) {

                mensaje.textContent =
                    "Ingresa el nombre del producto.";

                return;
            }


            if (!unidad) {

                mensaje.textContent =
                    "Ingresa la unidad del producto.";

                return;
            }


            const estacion =
                document.getElementById(
                    "producto-estacion"
                ).value;

            const producto = {

                nombre: nombre,

                categoria_id:
                    categoria
                        ? parseInt(categoria)
                        : null,

                unidad: unidad,

                stock_actual: esProductoEntero(
                    (document.getElementById("producto-categoria").selectedOptions[0] || {}).textContent,
                    unidad
                ) ? Math.round(stock) : stock,

                stock_minimo: minimo,

                codigo_barras: codigo || null,

                estacion:
                    esRestringido()
                        ? estacionDelCargo()
                        : (estacion || null),

                activo: true
            };


            // ====================================
            // EDITAR PRODUCTO
            // ====================================

            if (id) {

                mensaje.textContent =
                    "Actualizando producto...";


                const { error } =
                    await supabaseClient
                        .from("productos")
                        .update(producto)
                        .eq("id", id);


                if (error) {

                    console.error(
                        "Error actualizando producto:",
                        error
                    );

                    mensaje.textContent =
                        mensajeErrorProducto(
                            error,
                            "Error al actualizar el producto."
                        );

                    return;
                }


                if (puedeVerCostos()) {

                    const costosOk = await guardarCostos(id);

                    if (!costosOk) {

                        await cargarProductos();

                        mensaje.textContent =
                            "Producto actualizado, pero no se pudo guardar el costo.";

                        return;
                    }
                }


                mensaje.textContent =
                    "¡Producto actualizado!";


                await cargarProductos();

                await actualizarResumen();


                setTimeout(function() {

                    modalProducto
                        .classList
                        .add("hidden");

                }, 700);


                return;
            }


            // ====================================
            // NUEVO PRODUCTO
            // ====================================

            mensaje.textContent =
                "Guardando producto...";


            const { data, error } =
                await supabaseClient
                    .from("productos")
                    .insert([producto])
                    .select();


            if (error) {

                console.error(
                    "Error guardando producto:",
                    error
                );

                mensaje.textContent =
                    mensajeErrorProducto(
                        error,
                        "Error al guardar el producto."
                    );

                return;
            }


            console.log(
                "Producto guardado:",
                data
            );


            if (puedeVerCostos() && data && data[0]) {

                const costosOk =
                    await guardarCostos(data[0].id);

                if (!costosOk) {

                    await cargarProductos();

                    mensaje.textContent =
                        "Producto guardado, pero no se pudo guardar el costo.";

                    return;
                }
            }


            mensaje.textContent =
                "¡Producto guardado correctamente!";


            await cargarProductos();

            await actualizarResumen();


            setTimeout(function() {

                modalProducto
                    .classList
                    .add("hidden");

            }, 700);

        }
    );
}


// ========================================
// CARGAR PRODUCTOS
// ========================================

let versionTablaProductos = 0;


// "10/11 15:30" (o "—" si nunca se ha modificado)
function formatoUltimoCambio(fecha, correo) {

    if (!fecha) return "—";

    const d = new Date(fecha);

    if (isNaN(d.getTime())) return "—";

    const texto = d.toLocaleString("es-CL", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
    });

    return texto.replace(", ", " ");
}


// Verde si se modificó en las últimas 24 horas; gris si no.
function claseUltimoCambio(fecha) {

    const d = fecha ? new Date(fecha) : null;

    if (
        d && !isNaN(d.getTime()) &&
        Date.now() - d.getTime() < 24 * 60 * 60 * 1000
    ) {
        return "cambio-reciente";
    }

    return "cambio-antiguo";
}


async function cargarProductos() {

    const miVersion = ++versionTablaProductos;

    const tabla =
        document.getElementById(
            "productos-tabla"
        );

    if (!tabla) return;

    cargarPrioridad();


    tabla.innerHTML = `
        <tr>
            <td colspan="10" class="empty">
                Cargando productos...
            </td>
        </tr>
    `;


    const estacionFiltro =
        esRestringido() ? estacionDelCargo() : null;

    let consultaProductos =
        supabaseClient
            .from("productos")
            .select(`
                id,
                nombre,
                unidad,
                stock_actual,
                stock_minimo,
                prioridad,
                activo,
                categoria_id,
                ultima_modificacion,
                modificado_por,
                codigo_barras,
                estacion,
                categorias (
                    nombre
                )
            `)
            .eq("activo", true);

    if (estacionFiltro) {

        consultaProductos =
            consultaProductos.eq("estacion", estacionFiltro);
    }

    const { data, error } =
        await consultaProductos.order("nombre");


    if (error) {

        console.error(
            "Error cargando productos:",
            error
        );


        tabla.innerHTML = `
            <tr>
                <td colspan="10" class="empty">
                    Error al cargar productos.
                </td>
            </tr>
        `;

        return;
    }


    if (!data || data.length === 0) {

        tabla.innerHTML = `
            <tr>
                <td colspan="10" class="empty">
                    No hay productos registrados.
                </td>
            </tr>
        `;

        return;
    }


    const costos = await obtenerCostos();

    // Si mientras tanto se pidió otra carga, esta ya quedó vieja
    if (miVersion !== versionTablaProductos) return;


    tabla.innerHTML = "";

    const contenedorMovil =
        document.getElementById("productos-movil");

    if (contenedorMovil) contenedorMovil.innerHTML = "";


    data.forEach(function(producto) {

        let estado = "";
        let claseStock = "";


        if (producto.stock_actual <= 0) {

            estado = "Agotado";
            claseStock = "stock-agotado";

        }
        else if (
            producto.stock_actual <=
            producto.stock_minimo
        ) {

            estado = "Stock bajo";
            claseStock = "stock-bajo";

        }
        else {

            estado = "Normal";
            claseStock = "stock-normal";

        }


        const categoria =
            producto.categorias
                ? producto.categorias.nombre
                : "Sin categoría";


        const fila =
            document.createElement("tr");


        fila.dataset.id = producto.id;

        fila.dataset.codigo = producto.codigo_barras || "";

        const cambioTexto =
            formatoUltimoCambio(
                producto.ultima_modificacion,
                producto.modificado_por
            );

        fila.dataset.cambio = cambioTexto;

        const cambioClase =
            claseUltimoCambio(producto.ultima_modificacion);

        if (contenedorMovil) {

            contenedorMovil.appendChild(
                crearTarjetaProductoMovil(
                    producto,
                    categoria,
                    cambioTexto,
                    cambioClase
                )
            );
        }


        const costoProducto = costos[producto.id];

        const costoTexto =
            costoProducto
                ? formatoPeso(costoProducto.costo_unitario)
                : (puedeVerCostos() ? "—" : "");

        const ventaTexto =
            costoProducto
                ? formatoPeso(costoProducto.precio_venta)
                : (puedeVerCostos() ? "—" : "");


        const acciones =
            esSoloStock()
                ? `
                <button
                    class="btn-action btn-edit"
                    onclick="editarProducto(${producto.id})"
                >
                    Actualizar stock
                </button>
                `
                : `
                <button
                    class="btn-action btn-edit"
                    onclick="editarProducto(${producto.id})"
                >
                    Editar
                </button>

                <button
                    class="btn-action btn-delete"
                    onclick="desactivarProducto(${producto.id})"
                >
                    Desactivar
                </button>

                <button
                    type="button"
                    class="prioridad-circulo${producto.prioridad ? " activo" : ""}"
                    onclick="togglePrioridad(${producto.id}, ${!producto.prioridad})"
                    title="${producto.prioridad ? "Quitar prioridad" : "Marcar como prioridad"}"
                ></button>
                `;


        fila.innerHTML = `

            <td>
                <strong>
                    ${producto.nombre}
                </strong>
                <span class="ultimo-cambio-movil ${cambioClase}">
                    Últ. cambio: ${cambioTexto}
                </span>
            </td>

            <td>
                ${categoria}
            </td>

            <td>
                ${producto.unidad}
            </td>

            <td class="${claseStock}">
                ${stockMostrado(producto)}
            </td>

            <td>
                ${producto.stock_minimo}
            </td>

            <td class="${claseStock}">
                ${estado}
            </td>

            <td>
                ${costoTexto}
            </td>

            <td>
                ${ventaTexto}
            </td>

            <td class="celda-ultimo-cambio ${cambioClase}">
                ${cambioTexto}
            </td>

            <td>

                ${acciones}

            </td>

        `;


        tabla.appendChild(fila);

    });

    prepararChipsMovil(data);

    filtrarTarjetasMovil();

    actualizarBarraGuardarMovil();
}


// ========================================
// CARGAR PRODUCTOS PRIORITARIOS (INICIO)
// ========================================

async function cargarPrioridad() {

    const tabla =
        document.getElementById(
            "prioridad-tabla"
        );

    if (!tabla) return;


    tabla.innerHTML = `
        <tr>
            <td colspan="2" class="empty">
                Cargando productos prioritarios...
            </td>
        </tr>
    `;


    let consultaPrioridad =
        supabaseClient
            .from("productos")
            .select(`
                id,
                nombre,
                stock_actual,
                stock_minimo,
                estacion
            `)
            .eq("activo", true)
            .eq("prioridad", true);

    // Cocina y barra solo ven sus prioritarios
    if (filtroEstacionLectura()) {

        consultaPrioridad =
            consultaPrioridad.eq("estacion", filtroEstacionLectura());
    }

    const { data, error } =
        await consultaPrioridad.order("nombre");


    if (error) {

        console.error(
            "Error cargando productos prioritarios:",
            error
        );

        tabla.innerHTML = `
            <tr>
                <td colspan="2" class="empty">
                    Error al cargar la prioridad.
                </td>
            </tr>
        `;

        return;
    }


    if (!data || data.length === 0) {

        tabla.innerHTML = `
            <tr>
                <td colspan="2" class="empty">
                    No hay productos marcados como prioridad.
                </td>
            </tr>
        `;

        return;
    }


    tabla.innerHTML = "";


    data.forEach(function(producto) {

        let claseStock = "";


        if (producto.stock_actual <= 0) {

            claseStock = "stock-agotado";

        }
        else if (
            producto.stock_actual <=
            producto.stock_minimo
        ) {

            claseStock = "stock-bajo";

        }
        else {

            claseStock = "stock-normal";
        }


        const fila =
            document.createElement("tr");

        fila.innerHTML = `

            <td>
                <strong>
                    ${producto.nombre}
                </strong>
            </td>

            <td class="${claseStock}">
                ${stockMostrado(producto)}
            </td>

        `;


        tabla.appendChild(fila);
    });
}


// ========================================
// BUSCAR PRODUCTOS
// ========================================

const buscador =
    document.getElementById(
        "buscar-producto"
    );


if (buscador) {

    buscador.addEventListener(
        "input",
        function() {

            const texto =
                buscador.value
                    .toLowerCase()
                    .trim();


            const filas =
                document.querySelectorAll(
                    "#productos-tabla tr"
                );


            filas.forEach(function(fila) {

                const contenido =
                    (
                        fila.textContent +
                        " " +
                        (fila.dataset.codigo || "")
                    ).toLowerCase();


                fila.style.display =
                    contenido.includes(texto)
                        ? ""
                        : "none";

            });

        }
    );
}


// Un lector de código de barras escribe el código y pulsa Enter:
// si coincide con un producto, se abre directo para cambiar su stock.
if (buscador) {

    buscador.addEventListener(
        "keydown",
        function(e) {

            if (e.key !== "Enter") return;

            e.preventDefault();

            const codigo = buscador.value.trim();

            if (codigo) abrirProductoPorCodigo(codigo);
        }
    );
}


function mostrarMensajeEscaneo(texto, error) {

    const el = document.getElementById("escaneo-mensaje");

    if (!el) return;

    el.textContent = texto;

    el.classList.toggle("error", !!error);

    clearTimeout(mostrarMensajeEscaneo.t);

    if (texto) {

        mostrarMensajeEscaneo.t = setTimeout(function() {

            el.textContent = "";

        }, 6000);
    }
}


function abrirProductoPorCodigo(codigo) {

    const fila =
        Array.from(
            document.querySelectorAll("#productos-tabla tr")
        ).find(function(f) {

            return f.dataset.codigo === codigo;
        });

    if (!fila) {

        mostrarMensajeEscaneo(
            "El código " + codigo + " no está registrado en ningún producto.",
            true
        );

        return false;
    }

    if (buscador) {

        buscador.value = "";

        buscador.dispatchEvent(new Event("input"));
    }

    mostrarMensajeEscaneo("");

    editarProducto(fila.dataset.id);

    return true;
}


// ========================================
// ESCÁNER CON CÁMARA
// ========================================

let escanerActivo = null;

async function abrirEscaner(alLeer) {

    const modal = document.getElementById("modal-escaner");

    const video = document.getElementById("escaner-video");

    const estado = document.getElementById("escaner-estado");

    if (!modal || !video) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {

        alert("Este navegador no permite usar la cámara (se necesita https).");

        return;
    }

    cerrarEscaner();

    estado.textContent = "Iniciando cámara...";

    modal.classList.remove("hidden");

    const sesion = { activo: true, stream: null, control: null };

    escanerActivo = sesion;

    function leido(texto) {

        if (!sesion.activo || !texto) return;

        cerrarEscaner();

        if (navigator.vibrate) navigator.vibrate(120);

        alLeer(String(texto).trim());
    }

    try {

        // Resolución alta: los códigos de las botellas son chicos y la
        // cámara por defecto (640x480) no los alcanza a leer bien.
        sesion.stream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: { ideal: "environment" },
                width: { ideal: 1920 },
                height: { ideal: 1080 }
            },
            audio: false
        });

        if (!sesion.activo) {

            sesion.stream.getTracks().forEach(function(t) { t.stop(); });

            return;
        }

        video.srcObject = sesion.stream;

        await video.play();

        estado.textContent =
            "Pon el código dentro del recuadro, a unos 15-20 cm, con buena luz";

        configurarControlesCamara(sesion);

        if ("BarcodeDetector" in window) {

            const detector = new BarcodeDetector({
                formats: [
                    "ean_13", "ean_8", "upc_a", "upc_e",
                    "code_128", "code_39", "itf", "qr_code"
                ]
            });

            const ciclo = async function() {

                if (!sesion.activo) return;

                try {

                    const codigos = await detector.detect(video);

                    if (codigos.length) {

                        leido(codigos[0].rawValue);

                        return;
                    }

                } catch (err) { /* se sigue intentando */ }

                setTimeout(ciclo, 90);
            };

            ciclo();

            return;
        }

        // Navegadores sin BarcodeDetector (por ejemplo iPhone): librería ZXing
        const zxing = await import(
            "https://cdn.jsdelivr.net/npm/@zxing/browser@0.1.5/+esm"
        );

        const zxingLib = await import(
            "https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/+esm"
        );

        // Solo formatos de productos y "esfuérzate más": mucho más rápido y preciso
        const hints = new Map();

        hints.set(zxingLib.DecodeHintType.POSSIBLE_FORMATS, [
            zxingLib.BarcodeFormat.EAN_13,
            zxingLib.BarcodeFormat.EAN_8,
            zxingLib.BarcodeFormat.UPC_A,
            zxingLib.BarcodeFormat.UPC_E,
            zxingLib.BarcodeFormat.CODE_128,
            zxingLib.BarcodeFormat.CODE_39
        ]);

        hints.set(zxingLib.DecodeHintType.TRY_HARDER, true);

        const lector = new zxing.BrowserMultiFormatReader(hints, {
            delayBetweenScanAttempts: 80
        });

        sesion.control = await lector.decodeFromVideoElement(
            video,
            function(resultado) {

                if (resultado) leido(resultado.getText());
            }
        );

    } catch (err) {

        console.error("Error con la cámara:", err);

        estado.textContent =
            "No se pudo usar la cámara. Revisa el permiso del navegador.";
    }
}

// Enfoque continuo, linterna y zoom cuando la cámara los permite
function configurarControlesCamara(sesion) {

    const btnLinterna = document.getElementById("escaner-linterna");

    const btnZoom = document.getElementById("escaner-zoom");

    if (btnLinterna) btnLinterna.hidden = true;

    if (btnZoom) btnZoom.hidden = true;

    const pista = sesion.stream.getVideoTracks()[0];

    if (!pista || !pista.getCapabilities) return;

    const cap = pista.getCapabilities();

    function aplicar(avanzado) {

        return pista
            .applyConstraints({ advanced: [avanzado] })
            .catch(function() { /* no soportado */ });
    }

    if (cap.focusMode && cap.focusMode.indexOf("continuous") !== -1) {

        aplicar({ focusMode: "continuous" });
    }

    if (cap.torch && btnLinterna) {

        let encendida = false;

        btnLinterna.hidden = false;

        btnLinterna.textContent = "Linterna";

        btnLinterna.onclick = function() {

            encendida = !encendida;

            aplicar({ torch: encendida });

            btnLinterna.classList.toggle("activo", encendida);
        };
    }

    if (cap.zoom && btnZoom) {

        const min = cap.zoom.min || 1;

        const max = cap.zoom.max || 1;

        const niveles = [min, Math.min(max, min * 2), Math.min(max, min * 3)]
            .filter(function(v, i, a) { return a.indexOf(v) === i; });

        if (niveles.length > 1) {

            let i = 0;

            btnZoom.hidden = false;

            btnZoom.textContent = "Zoom x1";

            btnZoom.onclick = function() {

                i = (i + 1) % niveles.length;

                aplicar({ zoom: niveles[i] });

                btnZoom.textContent =
                    "Zoom x" + Math.round(niveles[i] / min);
            };
        }
    }
}


function cerrarEscaner() {

    const modal = document.getElementById("modal-escaner");

    const video = document.getElementById("escaner-video");

    if (escanerActivo) {

        escanerActivo.activo = false;

        if (escanerActivo.control && escanerActivo.control.stop) {

            try { escanerActivo.control.stop(); } catch (e) { /* nada */ }
        }

        if (escanerActivo.stream) {

            escanerActivo.stream.getTracks().forEach(function(t) { t.stop(); });
        }

        escanerActivo = null;
    }

    if (video) video.srcObject = null;

    if (modal) modal.classList.add("hidden");
}

document.addEventListener("DOMContentLoaded", function() {

    const btn = document.getElementById("btn-escanear");

    if (btn) {

        btn.addEventListener("click", function() {

            abrirEscaner(function(codigo) {

                if (buscador) buscador.value = codigo;

                abrirProductoPorCodigo(codigo);
            });
        });
    }

    const btnCodigo = document.getElementById("btn-escanear-codigo");

    if (btnCodigo) {

        btnCodigo.addEventListener("click", function() {

            abrirEscaner(function(codigo) {

                document.getElementById("producto-codigo").value = codigo;
            });
        });
    }

    const inputCodigo = document.getElementById("producto-codigo");

    // El lector USB termina con Enter: que no envíe el formulario
    if (inputCodigo) {

        inputCodigo.addEventListener("keydown", function(e) {

            if (e.key === "Enter") e.preventDefault();
        });
    }

    ["escaner-cerrar", "escaner-cancelar"].forEach(function(id) {

        const el = document.getElementById(id);

        if (el) el.addEventListener("click", cerrarEscaner);
    });
});


// ========================================
// MÓVIL PRIMERO (teléfono): barra inferior, inicio con atajos,
// tarjetas de producto con − y +, y guardado de varios cambios
// ========================================

// Cambios de stock hechos con − y + que aún no se guardan: { idProducto: nuevoValor }
const cambiosStockMovil = {};

// Lo que suman o restan los botones − y + de cada tarjeta
const PASO_STOCK_MOVIL = 0.1;

function estadoStockMovil(stock, minimo) {

    if (stock <= 0) return { clase: "agotado", texto: "AGOTADO" };

    if (stock <= minimo) return { clase: "bajo", texto: "BAJO" };

    return { clase: "ok", texto: "OK" };
}


function redondearStock(n) {

    return Math.round(n * 100) / 100;
}


// Las latas se cuentan por unidad: siempre números enteros
function stockMostrado(producto) {

    const cat = producto.categorias ? producto.categorias.nombre : "";

    return esProductoEntero(cat, producto.unidad)
        ? Math.round(Number(producto.stock_actual) || 0)
        : producto.stock_actual;
}


function esProductoEntero(categoria, unidad) {

    return /lata/i.test(String(categoria || "") + " " + String(unidad || ""));
}


function crearTarjetaProductoMovil(producto, categoria, cambioTexto, cambioClase) {

    const id = String(producto.id);

    const entero = esProductoEntero(categoria, producto.unidad);

    const paso = entero ? 1 : PASO_STOCK_MOVIL;

    const redondear = entero ? Math.round : redondearStock;

    const original = redondear(Number(producto.stock_actual) || 0);

    const minimo = Number(producto.stock_minimo) || 0;

    const valor =
        cambiosStockMovil[id] !== undefined
            ? cambiosStockMovil[id]
            : original;

    const tarjeta = document.createElement("div");

    tarjeta.className = "pm-card";

    tarjeta.dataset.id = id;

    tarjeta.dataset.original = String(original);

    tarjeta.dataset.minimo = String(minimo);

    tarjeta.dataset.categoria = categoria;

    tarjeta.dataset.texto =
        (
            producto.nombre + " " +
            categoria + " " +
            (producto.codigo_barras || "")
        ).toLowerCase();

    function el(tag, clase, texto) {

        const e = document.createElement(tag);

        if (clase) e.className = clase;

        if (texto !== undefined) e.textContent = texto;

        return e;
    }

    const arriba = el("div", "pm-arriba");

    const info = el("div", "pm-info");

    info.appendChild(el("strong", "pm-nombre", producto.nombre));

    info.appendChild(
        el("span", "pm-cambio " + cambioClase, "Últ. cambio: " + cambioTexto)
    );

    arriba.appendChild(info);

    arriba.appendChild(el("span", "pm-pill", ""));

    tarjeta.appendChild(arriba);

    const fila = el("div", "pm-fila");

    const menos = el("button", "pm-paso pm-menos", "−");

    menos.type = "button";

    menos.setAttribute("aria-label", "Quitar uno a " + producto.nombre);

    const centro = el("button", "pm-valor");

    centro.type = "button";

    centro.setAttribute("aria-label", "Editar " + producto.nombre);

    centro.appendChild(el("strong", "pm-numero", ""));

    centro.appendChild(el("span", "pm-unidad", producto.unidad || ""));

    const mas = el("button", "pm-paso pm-mas", "+");

    mas.type = "button";

    mas.setAttribute("aria-label", "Sumar uno a " + producto.nombre);

    fila.appendChild(menos);

    fila.appendChild(centro);

    fila.appendChild(mas);

    tarjeta.appendChild(fila);

    function pintar(v) {

        const est = estadoStockMovil(v, minimo);

        tarjeta.querySelector(".pm-numero").textContent = String(redondear(v));

        const pill = tarjeta.querySelector(".pm-pill");

        pill.textContent = est.texto;

        pill.className = "pm-pill pm-pill-" + est.clase;

        tarjeta.className =
            "pm-card pm-" + est.clase +
            (v !== original ? " pm-cambiado" : "");
    }

    function cambiar(delta) {

        const actual =
            cambiosStockMovil[id] !== undefined
                ? cambiosStockMovil[id]
                : original;

        const nuevo = Math.max(0, redondear(actual + delta));

        if (nuevo === original) {

            delete cambiosStockMovil[id];

        } else {

            cambiosStockMovil[id] = nuevo;
        }

        pintar(nuevo);

        actualizarBarraGuardarMovil();
    }

    // Cada toque suma o resta 0,1. Si se deja apretado, repite y acelera.
    function conRepeticion(boton, delta) {

        let espera = null;

        let repetir = null;

        let veces = 0;

        function parar() {

            clearTimeout(espera);

            clearInterval(repetir);

            espera = null;

            repetir = null;
        }

        boton.addEventListener("pointerdown", function(e) {

            if (e.button !== undefined && e.button !== 0) return;

            parar();

            veces = 0;

            cambiar(delta);

            espera = setTimeout(function() {

                repetir = setInterval(function() {

                    veces++;

                    // Después de un rato avanza de a 1 para llegar rápido
                    cambiar(veces > 12 ? delta * 10 : delta);

                }, 110);

            }, 450);
        });

        ["pointerup", "pointerleave", "pointercancel"].forEach(function(ev) {

            boton.addEventListener(ev, parar);
        });

        // Teclado (Enter o espacio): el clic sin puntero
        boton.addEventListener("click", function(e) {

            if (e.detail === 0) cambiar(delta);
        });
    }

    conRepeticion(menos, -paso);

    conRepeticion(mas, paso);

    // Tocar el número abre el producto para escribir una cantidad exacta
    centro.addEventListener("click", function() {

        editarProducto(producto.id);
    });

    pintar(valor);

    return tarjeta;
}


function actualizarBarraGuardarMovil() {

    const barra = document.getElementById("pm-guardar");

    const boton = document.getElementById("pm-guardar-btn");

    if (!barra || !boton) return;

    const n = Object.keys(cambiosStockMovil).length;

    barra.hidden = n === 0;

    boton.textContent =
        n === 1 ? "Guardar 1 cambio" : "Guardar " + n + " cambios";

    boton.disabled = false;
}


async function guardarCambiosStockMovil() {

    const boton = document.getElementById("pm-guardar-btn");

    const ids = Object.keys(cambiosStockMovil);

    if (ids.length === 0) return;

    boton.disabled = true;

    boton.textContent = "Guardando...";

    let fallos = 0;

    for (const id of ids) {

        const { error } = await supabaseClient
            .from("productos")
            .update({ stock_actual: cambiosStockMovil[id] })
            .eq("id", id);

        if (error) {

            console.error("Error guardando stock:", error);

            fallos++;

        } else {

            delete cambiosStockMovil[id];
        }
    }

    await cargarProductos();

    actualizarResumen();

    if (fallos > 0) {

        alert("No se pudieron guardar " + fallos + " cambio(s). Inténtalo de nuevo.");
    }
}


function descartarCambiosStockMovil() {

    Object.keys(cambiosStockMovil).forEach(function(id) {

        delete cambiosStockMovil[id];
    });

    cargarProductos();
}


function prepararChipsMovil(productos) {

    const cont = document.getElementById("pm-chips");

    if (!cont) return;

    const nombres = [];

    productos.forEach(function(p) {

        const n = p.categorias ? p.categorias.nombre : "Sin categoría";

        if (nombres.indexOf(n) === -1) nombres.push(n);
    });

    nombres.sort();

    cont.innerHTML = "";

    ["Todos"].concat(nombres).forEach(function(n) {

        const chip = document.createElement("button");

        chip.type = "button";

        chip.className = "pm-chip";

        chip.dataset.valor = n === "Todos" ? "" : n;

        chip.textContent = n;

        chip.addEventListener("click", function() {

            const buscador = document.getElementById("buscar-producto");

            if (!buscador) return;

            buscador.value = chip.dataset.valor;

            buscador.dispatchEvent(new Event("input"));
        });

        cont.appendChild(chip);
    });
}


function filtrarTarjetasMovil() {

    const buscador = document.getElementById("buscar-producto");

    const texto = buscador ? buscador.value.trim().toLowerCase() : "";

    document.querySelectorAll("#productos-movil .pm-card").forEach(function(t) {

        t.style.display =
            !texto || t.dataset.texto.indexOf(texto) !== -1 ? "" : "none";
    });

    document.querySelectorAll("#pm-chips .pm-chip").forEach(function(c) {

        c.classList.toggle(
            "activo",
            c.dataset.valor.toLowerCase() === texto
        );
    });
}


function nombrePila(correo) {

    const base = String(correo || "").split("@")[0].split(/[._-]/)[0];

    return base ? base.charAt(0).toUpperCase() + base.slice(1) : "";
}


function actualizarSaludoMovil(usuario) {

    const hola = document.getElementById("im-hola");

    const sub = document.getElementById("im-sub");

    const chip = document.getElementById("im-bar");

    const babilonia = barActual() === "babilonia";

    if (hola) hola.textContent = "Hola, " + (nombrePila(usuario && usuario.email) || "equipo");

    const rol = document.querySelector(".encargado");

    if (sub) sub.textContent = rol ? rol.textContent : "";

    if (!chip) return;

    const puedeCambiar = rolUsuario === "master" || rolUsuario === "admin";

    chip.textContent = (babilonia ? "Babilonia" : "Barista") + (puedeCambiar ? " ▾" : "");

    chip.disabled = !puedeCambiar;

    if (puedeCambiar) {

        chip.onclick = function() {

            try {

                localStorage.setItem("bar", babilonia ? "barista" : "babilonia");

            } catch (e) { /* sin almacenamiento */ }

            window.location.reload();
        };
    }
}


// Muestra solo los atajos que el cargo puede usar
function actualizarAccionesMovil() {

    const mapa = { escanear: null, entradas: "entradas", recetario: "recetario", reportes: "reportes" };

    document.querySelectorAll(".im-accion").forEach(function(b) {

        const seccion = mapa[b.dataset.ir];

        if (!seccion) return;

        const item = document.querySelector('.menu-item[data-section="' + seccion + '"]');

        b.style.display =
            item && item.style.display === "none" ? "none" : "";
    });

    document.querySelectorAll(".tab-movil[data-section-menu]").forEach(function(t) {

        const item = document.querySelector(
            '.menu-item[data-section="' + t.dataset.sectionMenu + '"]'
        );

        t.style.display =
            item && item.style.display === "none" ? "none" : "";
    });
}


function marcarTabActiva() {

    const activo = document.querySelector(".menu-item.active");

    const seccion = activo ? activo.dataset.section : "inicio";

    document.body.classList.toggle("seccion-inicio", seccion === "inicio");

    document.querySelectorAll(".tab-movil").forEach(function(t) {

        const propia = t.dataset.sectionMenu;

        t.classList.toggle(
            "activo",
            propia ? propia === seccion : (t.dataset.tab === "mas" && !["inicio", "productos"].includes(seccion))
        );
    });
}


let temporizadorPizarras = null;

function refrescarPizarrasInicio() {

    clearTimeout(temporizadorPizarras);

    temporizadorPizarras = setTimeout(async function() {

        const destinos = [
            { tabla: "ochenta_y_seis", id: "im-lista-86" },
            { tabla: "ciento_uno", id: "im-lista-101" }
        ];

        for (const d of destinos) {

            const caja = document.getElementById(d.id);

            if (!caja) continue;

            const { data, error } = await supabaseClient
                .from(d.tabla)
                .select("nombre")
                .in("estacion", filtroEstacionLectura() ? [filtroEstacionLectura()] : ["barra", "cocina"])
                .order("created_at", { ascending: false })
                .limit(50);

            if (error || !data) {

                caja.textContent = "—";

                continue;
            }

            if (data.length === 0) {

                caja.textContent = "Nada por ahora";

                continue;
            }

            caja.innerHTML = "";

            data.slice(0, 2).forEach(function(r) {

                const l = document.createElement("span");

                l.textContent = r.nombre;

                caja.appendChild(l);
            });

            if (data.length > 2) {

                const mas = document.createElement("span");

                mas.className = "im-mas";

                mas.textContent = "+" + (data.length - 2) + " más";

                caja.appendChild(mas);
            }
        }

    }, 400);
}


document.addEventListener("DOMContentLoaded", function() {

    // Barra inferior
    document.querySelectorAll(".tab-movil").forEach(function(t) {

        t.addEventListener("click", function() {

            const tab = t.dataset.tab;

            if (tab === "inicio" || tab === "productos") {

                abrirSeccion(tab);

            } else if (tab === "recetario") {

                const item = document.querySelector('.menu-item[data-section="recetario"]');

                if (item) item.click();

            } else if (tab === "mas") {

                const b = document.getElementById("menu-toggle");

                if (b) b.click();

            } else if (tab === "escanear") {

                escanearDesdeCualquierLado();
            }

            setTimeout(marcarTabActiva, 80);
        });
    });

    // Cualquier cambio de sección (menú, atajos) actualiza la barra
    document.addEventListener("click", function() {

        setTimeout(marcarTabActiva, 120);
    });

    // Atajos del inicio
    document.querySelectorAll(".im-accion").forEach(function(b) {

        b.addEventListener("click", function() {

            const ir = b.dataset.ir;

            if (ir === "escanear") {

                escanearDesdeCualquierLado();

                return;
            }

            const item = document.querySelector('.menu-item[data-section="' + ir + '"]');

            if (item) item.click();
        });
    });

    // Tarjetas 86 y 101 del inicio abren su pizarra
    [["im-pz-86", "p86-boton"], ["im-pz-101", "p101-boton"]].forEach(function(par) {

        const tarjeta = document.getElementById(par[0]);

        if (!tarjeta) return;

        tarjeta.addEventListener("click", function() {

            const boton = document.getElementById(par[1]);

            if (boton) boton.click();
        });
    });

    // Productos: filtro de tarjetas y guardado
    const buscador = document.getElementById("buscar-producto");

    if (buscador) buscador.addEventListener("input", filtrarTarjetasMovil);

    const guardar = document.getElementById("pm-guardar-btn");

    if (guardar) guardar.addEventListener("click", guardarCambiosStockMovil);

    const descartar = document.getElementById("pm-descartar");

    if (descartar) descartar.addEventListener("click", descartarCambiosStockMovil);

    marcarTabActiva();
});


// Abre la cámara y, al leer un código, va al producto para cambiar su stock
function escanearDesdeCualquierLado() {

    abrirEscaner(async function(codigo) {

        abrirSeccion("productos");

        await cargarProductos();

        abrirProductoPorCodigo(codigo);
    });
}


// ========================================
// DESACTIVAR PRODUCTO
// ========================================

async function desactivarProducto(id) {

    const confirmar =
        confirm(
            "¿Seguro que quieres desactivar este producto?"
        );


    if (!confirmar) return;


    const { error } =
        await supabaseClient
            .from("productos")
            .update({
                activo: false
            })
            .eq("id", id);


    if (error) {

        console.error(
            "Error desactivando producto:",
            error
        );

        alert(
            "No se pudo desactivar el producto."
        );

        return;
    }


    await cargarProductos();

    await actualizarResumen();
}


// ========================================
// MARCAR / QUITAR PRIORIDAD
// ========================================

async function togglePrioridad(id, nuevoValor) {

    const { error } =
        await supabaseClient
            .from("productos")
            .update({
                prioridad: nuevoValor
            })
            .eq("id", id);


    if (error) {

        console.error(
            "Error actualizando prioridad:",
            error
        );

        alert(
            "No se pudo actualizar la prioridad."
        );

        return;
    }


    await cargarProductos();
}


// ========================================
// EDITAR PRODUCTO
// ========================================

async function editarProducto(id) {

    await cargarCategorias();


    const { data, error } =
        await supabaseClient
            .from("productos")
            .select("*")
            .eq("id", id)
            .single();


    if (error) {

        console.error(
            "Error obteniendo producto:",
            error
        );

        alert(
            "No se pudo cargar el producto."
        );

        return;
    }


    document.getElementById(
        "producto-id"
    ).value = data.id;


    document.getElementById(
        "producto-nombre"
    ).value = data.nombre;


    document.getElementById(
        "producto-categoria"
    ).value =
        data.categoria_id || "";


    document.getElementById(
        "producto-estacion"
    ).value = data.estacion || "";

    ajustarFormularioProducto();


    document.getElementById(
        "producto-unidad"
    ).value = data.unidad;


    document.getElementById(
        "producto-stock"
    ).value = esProductoEntero(
        data.categorias ? data.categorias.nombre : "",
        data.unidad
    ) ? Math.round(Number(data.stock_actual) || 0) : data.stock_actual;


    document.getElementById(
        "producto-minimo"
    ).value = data.stock_minimo;


    document.getElementById(
        "producto-codigo"
    ).value = data.codigo_barras || "";


    const avisoCambio =
        document.getElementById("producto-ultimo-cambio");

    avisoCambio.textContent =
        "Última modificación: " +
        formatoUltimoCambio(data.ultima_modificacion);

    avisoCambio.className =
        "ultimo-cambio-modal " +
        claseUltimoCambio(data.ultima_modificacion);


    if (puedeVerCostos()) {

        const { data: costoActual } =
            await supabaseClient
                .from("producto_costos")
                .select("costo_unitario, precio_venta")
                .eq("producto_id", id)
                .maybeSingle();

        document.getElementById("producto-costo").value =
            costoActual ? costoActual.costo_unitario : 0;

        document.getElementById("producto-venta").value =
            costoActual ? costoActual.precio_venta : 0;
    }


    document.querySelector(
        "#modal-producto h2"
    ).textContent =
        "Editar producto";


    document.getElementById(
        "producto-mensaje"
    ).textContent = "";


    const restringido = esSoloStock();

    [
        "producto-nombre",
        "producto-categoria",
        "producto-unidad",
        "producto-minimo"
    ].forEach(function(campo) {

        document.getElementById(campo).disabled =
            restringido;

    });

    modalProducto.classList.toggle(
        "solo-stock",
        restringido
    );

    if (restringido) {

        document.querySelector(
            "#modal-producto h2"
        ).textContent = "Actualizar stock: " + data.nombre;
    }


    modalProducto
        .classList
        .remove("hidden");
}


// ========================================
// ENTRADAS (LISTA DE INGRESO)
// Se eligen productos, se arma una lista y al confirmar
// se registra todo junto y se suma al stock.
// ========================================

const ingresoProductoInput =
    document.getElementById("ingreso-producto");
const ingresoCantidadInput =
    document.getElementById("ingreso-cantidad");
const ingresoListaBody =
    document.getElementById("ingreso-lista");
const ingresoMensaje =
    document.getElementById("ingreso-mensaje");

let catalogoIngreso = [];       // productos activos
let listaIngreso = [];          // lo que se va a ingresar
let responsableIngreso = "";    // quién registra

function escaparTexto(valor) {
    return String(valor == null ? "" : valor)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function nombreDesdeCorreo(correo) {
    const local = String(correo || "").split("@")[0];
    if (!local) return "Sin nombre";
    return local.charAt(0).toUpperCase() + local.slice(1);
}

function etiquetaProductoIngreso(producto) {
    return `${producto.nombre} (${producto.unidad || "un"})`;
}

function numeroIngreso(valor) {
    return Number(valor).toLocaleString(
        "es-CL",
        { maximumFractionDigits: 2 }
    );
}

function mostrarMensajeIngreso(texto, esError) {
    if (!ingresoMensaje) return;
    ingresoMensaje.textContent = texto;
    ingresoMensaje.classList.toggle("error", !!esError);
}

async function cargarProductosParaEntrada() {
    const datalist =
        document.getElementById("ingreso-productos-lista");
    if (!datalist) return;

    const estacionEntrada =
        esRestringido() ? estacionDelCargo() : null;

    let consultaEntrada =
        supabaseClient
            .from("productos")
            .select("id, nombre, unidad, stock_actual")
            .eq("activo", true);

    if (estacionEntrada) {

        consultaEntrada =
            consultaEntrada.eq("estacion", estacionEntrada);
    }

    consultaEntrada = consultaEntrada.order("nombre");

    const [respuestaProductos, respuestaUsuario] =
        await Promise.all([
            consultaEntrada,
            supabaseClient.auth.getUser()
        ]);

    if (respuestaProductos.error) {
        console.error(
            "Error cargando productos para ingreso:",
            respuestaProductos.error
        );
        mostrarMensajeIngreso(
            "No se pudieron cargar los productos.",
            true
        );
        return;
    }

    catalogoIngreso = respuestaProductos.data || [];

    // Si un producto ya está en la lista, refresca su stock mostrado
    listaIngreso.forEach(function(item) {
        const actual = catalogoIngreso.find(function(p) {
            return p.id === item.id;
        });
        if (actual) item.stock = Number(actual.stock_actual || 0);
    });

    datalist.innerHTML = "";
    catalogoIngreso.forEach(function(producto) {
        const option = document.createElement("option");
        option.value = etiquetaProductoIngreso(producto);
        option.label = `Stock: ${producto.stock_actual}`;
        datalist.appendChild(option);
    });

    const usuario =
        respuestaUsuario.data && respuestaUsuario.data.user;
    responsableIngreso =
        usuario ? nombreDesdeCorreo(usuario.email) : "";
    const quien =
        document.getElementById("ingreso-responsable");
    if (quien) {
        quien.textContent = responsableIngreso || "-";
    }

    renderListaIngreso();
}

function buscarProductoIngreso(texto) {
    const buscado = texto.trim().toLowerCase();
    if (!buscado) return null;

    const exacto = catalogoIngreso.find(function(p) {
        return etiquetaProductoIngreso(p).toLowerCase() === buscado;
    });
    if (exacto) return exacto;

    const porNombre = catalogoIngreso.filter(function(p) {
        return p.nombre.trim().toLowerCase() === buscado;
    });
    return porNombre.length === 1 ? porNombre[0] : null;
}

function renderListaIngreso() {
    if (!ingresoListaBody) return;

    const contador =
        document.getElementById("ingreso-contador");
    if (contador) {
        contador.textContent =
            listaIngreso.length === 1
                ? "1 producto"
                : `${listaIngreso.length} productos`;
    }

    if (listaIngreso.length === 0) {
        ingresoListaBody.innerHTML = `
            <tr>
                <td colspan="5" class="empty">
                    Aún no agregas productos a la lista.
                </td>
            </tr>
        `;
        return;
    }

    ingresoListaBody.innerHTML = "";
    listaIngreso.forEach(function(item, indice) {
        const fila = document.createElement("tr");
        fila.innerHTML = `
            <td>
                <strong>${escaparTexto(item.nombre)}</strong>
                <span class="ingreso-unidad">${escaparTexto(item.unidad)}</span>
            </td>
            <td>${numeroIngreso(item.stock)}</td>
            <td>
                <input
                    type="number"
                    class="ingreso-cantidad-fila"
                    min="0.01"
                    step="0.01"
                    value="${item.cantidad}"
                >
            </td>
            <td class="ingreso-stock-nuevo">
                ${numeroIngreso(item.stock + item.cantidad)}
            </td>
            <td>
                <button
                    type="button"
                    class="factura-detalle-quitar"
                    aria-label="Quitar de la lista"
                >&times;</button>
            </td>
        `;

        const inputCantidad =
            fila.querySelector(".ingreso-cantidad-fila");
        inputCantidad.addEventListener("input", function() {
            const valor = parseFloat(inputCantidad.value);
            item.cantidad = valor > 0 ? valor : 0;
            fila.querySelector(".ingreso-stock-nuevo")
                .textContent =
                    numeroIngreso(item.stock + item.cantidad);
        });

        fila.querySelector("button").addEventListener(
            "click",
            function() {
                listaIngreso.splice(indice, 1);
                renderListaIngreso();
            }
        );

        ingresoListaBody.appendChild(fila);
    });
}

function agregarAListaIngreso() {
    mostrarMensajeIngreso("");

    const producto =
        buscarProductoIngreso(ingresoProductoInput.value);
    const cantidad =
        parseFloat(ingresoCantidadInput.value);

    if (!producto) {
        mostrarMensajeIngreso(
            "Elige un producto de la lista de sugerencias.",
            true
        );
        return;
    }
    if (!cantidad || cantidad <= 0) {
        mostrarMensajeIngreso(
            "Ingresa una cantidad válida.",
            true
        );
        return;
    }

    const existente = listaIngreso.find(function(item) {
        return item.id === producto.id;
    });
    if (existente) {
        existente.cantidad += cantidad;
    } else {
        listaIngreso.push({
            id: producto.id,
            nombre: producto.nombre,
            unidad: producto.unidad || "un",
            stock: Number(producto.stock_actual || 0),
            cantidad: cantidad
        });
    }

    ingresoProductoInput.value = "";
    ingresoCantidadInput.value = "";
    ingresoProductoInput.focus();
    renderListaIngreso();
}

const ingresoAgregarBtn =
    document.getElementById("ingreso-agregar-btn");
if (ingresoAgregarBtn) {
    ingresoAgregarBtn.addEventListener(
        "click",
        agregarAListaIngreso
    );
    [ingresoProductoInput, ingresoCantidadInput].forEach(
        function(campo) {
            campo.addEventListener("keydown", function(e) {
                if (e.key === "Enter") {
                    e.preventDefault();
                    agregarAListaIngreso();
                }
            });
        }
    );
}

const ingresoVaciarBtn =
    document.getElementById("ingreso-vaciar-btn");
if (ingresoVaciarBtn) {
    ingresoVaciarBtn.addEventListener("click", function() {
        listaIngreso = [];
        mostrarMensajeIngreso("");
        renderListaIngreso();
    });
}

const ingresoConfirmarBtn =
    document.getElementById("ingreso-confirmar-btn");
if (ingresoConfirmarBtn) {
    ingresoConfirmarBtn.addEventListener(
        "click",
        async function() {
            const items = listaIngreso.filter(function(item) {
                return item.cantidad > 0;
            });

            if (items.length === 0) {
                mostrarMensajeIngreso(
                    "Agrega al menos un producto con cantidad.",
                    true
                );
                return;
            }
            if (items.length !== listaIngreso.length) {
                mostrarMensajeIngreso(
                    "Hay productos con cantidad 0. Corrígelos o quítalos.",
                    true
                );
                return;
            }

            ingresoConfirmarBtn.disabled = true;
            mostrarMensajeIngreso("Registrando ingreso...");

            const { error } =
                await supabaseClient.rpc("registrar_ingreso", {
                    p_items: items.map(function(item) {
                        return {
                            producto_id: item.id,
                            cantidad: item.cantidad
                        };
                    }),
                    p_proveedor: null,
                    p_documento: null,
                    p_observacion:
                        document.getElementById("ingreso-observacion")
                            .value.trim() || null
                });

            ingresoConfirmarBtn.disabled = false;

            if (error) {
                console.error("Error registrando ingreso:", error);
                const falta =
                    error.code === "PGRST202" ||
                    /registrar_ingreso/.test(error.message || "");
                mostrarMensajeIngreso(
                    falta
                        ? "Falta ejecutar entradas_ingresos.sql en Supabase."
                        : "No se pudo registrar el ingreso: " +
                          (error.message || "error desconocido"),
                    true
                );
                return;
            }

            const cantidadProductos = items.length;
            listaIngreso = [];
            ["ingreso-observacion"]
                .forEach(function(id) {
                    document.getElementById(id).value = "";
                });
            renderListaIngreso();
            mostrarMensajeIngreso(
                cantidadProductos === 1
                    ? "¡Ingreso registrado! Se actualizó el stock de 1 producto."
                    : `¡Ingreso registrado! Se actualizó el stock de ${cantidadProductos} productos.`
            );

            await Promise.all([
                cargarEntradas(),
                cargarProductosParaEntrada(),
                cargarProductos(),
                actualizarResumen()
            ]);
        }
    );
}

// ========================================
// HISTORIAL DE INGRESOS
// ========================================
async function cargarEntradas() {
    const tabla =
        document.getElementById("entradas-tabla");
    if (!tabla) return;

    tabla.innerHTML = `
        <tr>
            <td colspan="4" class="empty">
                Cargando ingresos...
            </td>
        </tr>
    `;

    const columnas = `
        id,
        cantidad,
        proveedor,
        documento,
        observacion,
        created_at,
        productos (
            nombre,
            unidad
        )
    `;

    let { data, error } =
        await supabaseClient
            .from("entradas")
            .select(columnas + ", ingreso_id, registrado_por")
            .order("created_at", { ascending: false })
            .limit(500);

    if (error) {
        // Si todavía no se ejecutó el SQL nuevo, muestra lo antiguo
        const respaldo =
            await supabaseClient
                .from("entradas")
                .select(columnas)
                .order("created_at", { ascending: false })
                .limit(500);
        data = respaldo.data;
        error = respaldo.error;
    }

    if (error) {
        console.error("Error cargando entradas:", error);
        tabla.innerHTML = `
            <tr>
                <td colspan="4" class="empty">
                    Error al cargar los ingresos.
                </td>
            </tr>
        `;
        return;
    }

    if (!data || data.length === 0) {
        tabla.innerHTML = `
            <tr>
                <td colspan="4" class="empty">
                    No hay ingresos registrados.
                </td>
            </tr>
        `;
        return;
    }

    // Agrupa las filas que pertenecen al mismo ingreso
    const grupos = [];
    const indice = {};
    data.forEach(function(entrada) {
        const clave = entrada.ingreso_id
            ? "g" + entrada.ingreso_id
            : "e" + entrada.id;
        if (!indice[clave]) {
            indice[clave] = {
                fecha: entrada.created_at,
                quien: entrada.registrado_por,
                proveedor: entrada.proveedor,
                documento: entrada.documento,
                observacion: entrada.observacion,
                items: []
            };
            grupos.push(indice[clave]);
        }
        indice[clave].items.push(entrada);
    });

    tabla.innerHTML = "";
    grupos.forEach(function(grupo) {
        const fecha = new Date(grupo.fecha).toLocaleString(
            "es-CL",
            { dateStyle: "short", timeStyle: "short" }
        );

        const productos = grupo.items.map(function(entrada) {
            const nombre = entrada.productos
                ? entrada.productos.nombre
                : "Producto eliminado";
            const unidad = entrada.productos
                ? entrada.productos.unidad || ""
                : "";
            return `
                <li>
                    <strong>${escaparTexto(nombre)}</strong>
                    <span class="ingreso-hist-cant">
                        +${numeroIngreso(entrada.cantidad)} ${escaparTexto(unidad)}
                    </span>
                </li>
            `;
        }).join("");


        const fila = document.createElement("tr");
        fila.innerHTML = `
            <td>${fecha}</td>
            <td>${grupo.quien ? escaparTexto(nombreDesdeCorreo(grupo.quien)) : "-"}</td>
            <td><ul class="ingreso-hist-lista">${productos}</ul></td>
            <td>${escaparTexto(grupo.observacion) || "-"}</td>
        `;
        tabla.appendChild(fila);
    });
}

// ========================================
// RESUMEN DEL INICIO
// ========================================

// Aviso de "productos por reponer" en el Inicio
function actualizarBannerAtencion(stockBajo, agotados) {

    const banner = document.getElementById("banner-atencion");

    if (!banner) return;

    if (stockBajo === 0 || esSoloStock()) {

        banner.hidden = true;

        return;
    }

    const bajoSolo = stockBajo - agotados;

    document.getElementById("banner-titulo").textContent =
        stockBajo === 1
            ? "1 producto por reponer"
            : stockBajo + " productos por reponer";

    const partes = [];

    if (agotados > 0) {
        partes.push(
            agotados === 1
                ? "1 agotado"
                : agotados + " agotados"
        );
    }

    if (bajoSolo > 0) {
        partes.push(bajoSolo + " bajo el mínimo");
    }

    document.getElementById("banner-detalle").textContent =
        partes.join(" · ");

    banner.hidden = false;
}


async function actualizarResumen() {

    const totalProductos =
        document.getElementById(
            "total-productos"
        );

    const totalEntradas =
        document.getElementById(
            "total-entradas"
        );

    const totalStockBajo =
        document.getElementById(
            "total-stock-bajo"
        );


    if (
        !totalProductos &&
        !totalEntradas &&
        !totalStockBajo
    ) {

        return;
    }


    let consultaResumen =
        supabaseClient
            .from("productos")
            .select(
                "id, stock_actual, stock_minimo"
            )
            .eq("activo", true);

    if (filtroEstacionLectura()) {

        consultaResumen =
            consultaResumen.eq("estacion", filtroEstacionLectura());
    }

    const { data: productos, error: errorProductos } =
        await consultaResumen;


    if (!errorProductos && productos) {

        if (totalProductos) {

            totalProductos.textContent =
                productos.length;

        }


        const stockBajo =
            productos.filter(function(producto) {

                return Number(producto.stock_actual) <=
                    Number(producto.stock_minimo);

            }).length;


        if (totalStockBajo) {

            totalStockBajo.textContent =
                stockBajo;

        }


        const agotados =
            productos.filter(function(producto) {

                return Number(producto.stock_actual) <= 0;

            }).length;

        actualizarBannerAtencion(
            stockBajo,
            agotados
        );

    }


    const valorInventario =
        document.getElementById("valor-inventario");

    const valorVenta =
        document.getElementById("valor-venta");

    if (
        (valorInventario || valorVenta) &&
        puedeVerCostos() &&
        !errorProductos &&
        productos
    ) {

        const costos = await obtenerCostos();

        let totalCosto = 0;
        let totalVenta = 0;

        productos.forEach(function(producto) {

            const c = costos[producto.id];

            if (c) {

                const stock = Number(producto.stock_actual);

                totalCosto += stock * Number(c.costo_unitario);
                totalVenta += stock * Number(c.precio_venta);
            }
        });

        if (valorInventario) {
            valorInventario.textContent =
                formatoPeso(Math.round(totalCosto));
        }

        if (valorVenta) {
            valorVenta.textContent =
                formatoPeso(Math.round(totalVenta));
        }
    }


    const { count, error: errorEntradas } =
        await supabaseClient
            .from("entradas")
            .select(
                "id",
                {
                    count: "exact",
                    head: true
                }
            );


    if (!errorEntradas && totalEntradas) {

        totalEntradas.textContent =
            count || 0;

    }
}


// ========================================
// CARGAR DATOS INICIALES
// ========================================

if (
    window.location.pathname.includes(
        "dashboard.html"
    )
) {

    cargarProductos();

    actualizarResumen();

}
// ========================================
// TARJETA STOCK BAJO
// ========================================

const cardStockBajo =
    document.getElementById("card-stock-bajo");

if (cardStockBajo) {

    cardStockBajo.addEventListener(
        "click",
        async function() {

            // Ir a Productos
            const botonProductos =
                document.querySelector(
                    '.menu-item[data-section="productos"]'
                );

            if (botonProductos) {
                botonProductos.click();
            }

            // Esperar a que carguen los productos
            await cargarProductos();

            // Mostrar solamente stock bajo
            const filas =
                document.querySelectorAll(
                    "#productos-tabla tr"
                );

            filas.forEach(function(fila) {

                const stockElement =
                    fila.querySelector(
                        "td:nth-child(4)"
                    );

                const minimoElement =
                    fila.querySelector(
                        "td:nth-child(5)"
                    );

                if (
                    !stockElement ||
                    !minimoElement
                ) {
                    return;
                }

                const stock =
                    parseFloat(
                        stockElement.textContent
                    ) || 0;

                const minimo =
                    parseFloat(
                        minimoElement.textContent
                    ) || 0;

                if (stock <= minimo) {

                    fila.style.display = "";

                } else {

                    fila.style.display = "none";

                }

            });

        }
    );
}

// ========================================
// FACTURAS
// ========================================

const btnNuevaFactura =
    document.getElementById("btn-nueva-factura");

const modalFactura =
    document.getElementById("modal-factura");

const facturaForm =
    document.getElementById("factura-form");

const facturaDetalleLista =
    document.getElementById("factura-detalle-lista");

const modalVerFactura =
    document.getElementById("modal-ver-factura");


let productosParaFactura = [];


// Trae los productos activos (una vez) para llenar
// los selects del detalle de la factura

async function obtenerProductosParaFactura() {

    const { data, error } =
        await supabaseClient
            .from("productos")
            .select("id, nombre, costo_unitario")
            .eq("activo", true)
            .order("nombre");

    if (error) {

        console.error(
            "Error cargando productos para factura:",
            error
        );

        productosParaFactura = [];
        return;
    }

    productosParaFactura = data || [];
}


// Crea una fila de detalle (producto / cantidad / valor)

function crearFilaDetalleFactura() {

    const fila =
        document.createElement("div");

    fila.className = "factura-detalle-row";


    let opciones = `
        <option value="">
            Seleccionar producto
        </option>
    `;

    productosParaFactura.forEach(function(producto) {

        opciones += `
            <option
                value="${producto.id}"
                data-costo="${producto.costo_unitario || 0}"
            >
                ${producto.nombre}
            </option>
        `;

    });


    fila.innerHTML = `

        <select class="factura-detalle-producto">
            ${opciones}
        </select>

        <input
            type="number"
            class="factura-detalle-cantidad"
            min="0.01"
            step="0.01"
            placeholder="Cant."
        >

        <input
            type="number"
            class="factura-detalle-valor"
            min="0"
            step="1"
            placeholder="Valor unit."
        >

        <span class="factura-detalle-subtotal">
            $0
        </span>

        <button
            type="button"
            class="factura-detalle-quitar"
        >
            ×
        </button>

    `;


    const select =
        fila.querySelector(
            ".factura-detalle-producto"
        );

    const inputCantidad =
        fila.querySelector(
            ".factura-detalle-cantidad"
        );

    const inputValor =
        fila.querySelector(
            ".factura-detalle-valor"
        );


    // Al elegir un producto, sugiere su costo como valor unitario

    select.addEventListener("change", function() {

        const opcionElegida =
            select.selectedOptions[0];

        const costo =
            opcionElegida
                ? opcionElegida.dataset.costo
                : "";

        if (costo && !inputValor.value) {

            inputValor.value = costo;
        }

        recalcularTotalFactura();
    });


    inputCantidad.addEventListener(
        "input", recalcularTotalFactura
    );

    inputValor.addEventListener(
        "input", recalcularTotalFactura
    );


    fila.querySelector(
        ".factura-detalle-quitar"
    ).addEventListener("click", function() {

        fila.remove();
        recalcularTotalFactura();
    });


    return fila;
}


function recalcularTotalFactura() {

    let total = 0;

    const filas =
        facturaDetalleLista.querySelectorAll(
            ".factura-detalle-row"
        );

    filas.forEach(function(fila) {

        const cantidad =
            parseFloat(
                fila.querySelector(
                    ".factura-detalle-cantidad"
                ).value
            ) || 0;

        const valor =
            parseFloat(
                fila.querySelector(
                    ".factura-detalle-valor"
                ).value
            ) || 0;

        const subtotal =
            cantidad * valor;

        fila.querySelector(
            ".factura-detalle-subtotal"
        ).textContent =
            "$" + subtotal.toLocaleString("es-CL");

        total += subtotal;
    });


    const totalElement =
        document.getElementById("factura-total");

    if (totalElement) {

        totalElement.textContent =
            "$" + total.toLocaleString("es-CL");
    }

    return total;
}


if (btnNuevaFactura) {

    btnNuevaFactura.addEventListener(
        "click",
        async function() {

            facturaForm.reset();

            document.getElementById(
                "factura-mensaje"
            ).textContent = "";

            facturaDetalleLista.innerHTML = "";

            await obtenerProductosParaFactura();

            facturaDetalleLista.appendChild(
                crearFilaDetalleFactura()
            );

            recalcularTotalFactura();

            modalFactura.classList.remove("hidden");
        }
    );
}


if (document.getElementById("btn-agregar-detalle-factura")) {

    document.getElementById(
        "btn-agregar-detalle-factura"
    ).addEventListener("click", function() {

        facturaDetalleLista.appendChild(
            crearFilaDetalleFactura()
        );
    });
}


if (facturaForm) {

    facturaForm.addEventListener(
        "submit",
        async function(event) {

            event.preventDefault();

            const mensaje =
                document.getElementById(
                    "factura-mensaje"
                );

            mensaje.textContent =
                "Guardando factura...";


            const nombre =
                document.getElementById(
                    "factura-nombre"
                ).value.trim();

            const rut =
                document.getElementById(
                    "factura-rut"
                ).value.trim();

            const giro =
                document.getElementById(
                    "factura-giro"
                ).value.trim();

            const tipoGiro =
                document.getElementById(
                    "factura-tipo-giro"
                ).value.trim();

            const direccion =
                document.getElementById(
                    "factura-direccion"
                ).value.trim();

            const comuna =
                document.getElementById(
                    "factura-comuna"
                ).value.trim();

            const ciudad =
                document.getElementById(
                    "factura-ciudad"
                ).value.trim();

            const contacto =
                document.getElementById(
                    "factura-contacto"
                ).value.trim();


            if (!nombre || !rut) {

                mensaje.textContent =
                    "Completa nombre y RUT.";

                return;
            }


            const filas =
                Array.from(
                    facturaDetalleLista.querySelectorAll(
                        ".factura-detalle-row"
                    )
                );

            const items = [];

            for (const fila of filas) {

                const productoId =
                    fila.querySelector(
                        ".factura-detalle-producto"
                    ).value;

                const cantidad =
                    parseFloat(
                        fila.querySelector(
                            ".factura-detalle-cantidad"
                        ).value
                    );

                const valor =
                    parseFloat(
                        fila.querySelector(
                            ".factura-detalle-valor"
                        ).value
                    );

                const nombreProducto =
                    fila.querySelector(
                        ".factura-detalle-producto"
                    ).selectedOptions[0]
                        ? fila.querySelector(
                            ".factura-detalle-producto"
                        ).selectedOptions[0].textContent.trim()
                        : "";

                if (
                    productoId &&
                    cantidad > 0 &&
                    valor >= 0
                ) {

                    items.push({
                        producto_id: parseInt(productoId),
                        producto_nombre: nombreProducto,
                        cantidad: cantidad,
                        valor_unitario: valor
                    });
                }
            }


            if (items.length === 0) {

                mensaje.textContent =
                    "Agrega al menos un producto con cantidad y valor.";

                return;
            }


            const total =
                recalcularTotalFactura();


            const { data: facturaCreada, error: errorFactura } =
                await supabaseClient
                    .from("facturas")
                    .insert([{
                        nombre: nombre,
                        rut: rut,
                        giro: giro || null,
                        tipo_giro: tipoGiro || null,
                        direccion: direccion || null,
                        comuna: comuna || null,
                        ciudad: ciudad || null,
                        contacto: contacto || null,
                        total: total
                    }])
                    .select()
                    .single();


            if (errorFactura) {

                console.error(
                    "Error guardando factura:",
                    errorFactura
                );

                mensaje.textContent =
                    "Error al guardar la factura.";

                return;
            }


            const detalleAInsertar =
                items.map(function(item) {

                    return {
                        factura_id: facturaCreada.id,
                        producto_id: item.producto_id,
                        producto_nombre: item.producto_nombre,
                        cantidad: item.cantidad,
                        valor_unitario: item.valor_unitario
                    };
                });


            const { error: errorDetalle } =
                await supabaseClient
                    .from("factura_detalle")
                    .insert(detalleAInsertar);


            if (errorDetalle) {

                console.error(
                    "Error guardando el detalle de la factura:",
                    errorDetalle
                );

                mensaje.textContent =
                    "La factura se guardó, pero hubo un error con el detalle.";

                return;
            }


            mensaje.textContent =
                "¡Factura guardada correctamente!";

            await cargarFacturas();

            setTimeout(function() {

                modalFactura.classList.add("hidden");

            }, 900);
        }
    );
}


// ========================================
// LISTAR FACTURAS
// ========================================

async function cargarFacturas() {

    const tabla =
        document.getElementById("facturas-tabla");

    if (!tabla) return;

    tabla.innerHTML = `
        <tr>
            <td colspan="5" class="empty">
                Cargando facturas...
            </td>
        </tr>
    `;


    const { data, error } =
        await supabaseClient
            .from("facturas")
            .select("*")
            .order("creado_en", { ascending: false });


    if (error) {

        console.error(
            "Error cargando facturas:",
            error
        );

        tabla.innerHTML = `
            <tr>
                <td colspan="5" class="empty">
                    Error al cargar facturas.
                </td>
            </tr>
        `;

        return;
    }


    if (!data || data.length === 0) {

        tabla.innerHTML = `
            <tr>
                <td colspan="5" class="empty">
                    No hay facturas registradas.
                </td>
            </tr>
        `;

        return;
    }


    tabla.innerHTML = "";

    data.forEach(function(factura) {

        const fila =
            document.createElement("tr");

        const fecha =
            new Date(factura.creado_en)
                .toLocaleDateString("es-CL");

        fila.innerHTML = `

            <td>${fecha}</td>

            <td><strong>${factura.nombre}</strong></td>

            <td>${factura.rut}</td>

            <td>$${Number(factura.total || 0).toLocaleString("es-CL")}</td>

            <td>

                <button
                    class="btn-action btn-edit"
                    onclick="verFactura(${factura.id})"
                >
                    Ver
                </button>

                <button
                    class="btn-action btn-delete"
                    onclick="eliminarFactura(${factura.id})"
                >
                    Eliminar
                </button>

            </td>

        `;

        tabla.appendChild(fila);
    });
}


async function verFactura(id) {

    const { data: factura, error: errorFactura } =
        await supabaseClient
            .from("facturas")
            .select("*")
            .eq("id", id)
            .single();

    if (errorFactura) {

        console.error(
            "Error obteniendo factura:",
            errorFactura
        );

        alert("No se pudo cargar la factura.");
        return;
    }


    const { data: detalle, error: errorDetalle } =
        await supabaseClient
            .from("factura_detalle")
            .select("*")
            .eq("factura_id", id);

    if (errorDetalle) {

        console.error(
            "Error obteniendo el detalle:",
            errorDetalle
        );
    }


    document.getElementById(
        "ver-factura-nombre"
    ).textContent = factura.nombre;

    document.getElementById(
        "ver-factura-rut"
    ).textContent = "RUT: " + factura.rut;

    document.getElementById(
        "ver-factura-giro"
    ).textContent = factura.giro || "-";

    document.getElementById(
        "ver-factura-tipo-giro"
    ).textContent = factura.tipo_giro || "-";

    document.getElementById(
        "ver-factura-direccion"
    ).textContent = factura.direccion || "-";

    document.getElementById(
        "ver-factura-comuna"
    ).textContent = factura.comuna || "-";

    document.getElementById(
        "ver-factura-ciudad"
    ).textContent = factura.ciudad || "-";

    document.getElementById(
        "ver-factura-contacto"
    ).textContent = factura.contacto || "-";


    const contenedorProductos =
        document.getElementById(
            "ver-factura-productos"
        );

    contenedorProductos.innerHTML = "";

    (detalle || []).forEach(function(item) {

        const fila =
            document.createElement("div");

        fila.className = "detalle-row";

        fila.innerHTML = `
            <span>
                ${item.producto_nombre || "Producto"}
                (x${item.cantidad})
            </span>
            <strong>
                $${Number(item.subtotal || (item.cantidad * item.valor_unitario)).toLocaleString("es-CL")}
            </strong>
        `;

        contenedorProductos.appendChild(fila);
    });


    document.getElementById(
        "ver-factura-total"
    ).textContent =
        "$" + Number(factura.total || 0).toLocaleString("es-CL");


    modalVerFactura.classList.remove("hidden");
}


async function eliminarFactura(id) {

    const confirmar =
        confirm(
            "¿Seguro que quieres eliminar esta factura? Esta acción no se puede deshacer."
        );

    if (!confirmar) return;

    const { error } =
        await supabaseClient
            .from("facturas")
            .delete()
            .eq("id", id);

    if (error) {

        console.error(
            "Error eliminando factura:",
            error
        );

        alert("No se pudo eliminar la factura.");
        return;
    }

    await cargarFacturas();
}


// ========================================
// REPORTES
// ========================================

let reporteActual = [];


function calcularEstadoProducto(producto) {

    if (producto.stock_actual <= 0) {

        return { estado: "Agotado", clase: "stock-agotado" };
    }

    if (producto.stock_actual <= producto.stock_minimo) {

        return { estado: "Stock bajo", clase: "stock-bajo" };
    }

    return { estado: "Normal", clase: "stock-normal" };
}


async function cargarReportes() {

    const tabla =
        document.getElementById("reportes-tabla");

    if (!tabla) return;

    tabla.innerHTML = `
        <tr>
            <td colspan="5" class="empty">
                Cargando reporte...
            </td>
        </tr>
    `;


    let consultaReporte =
        supabaseClient
            .from("productos")
            .select("id, nombre, stock_actual, stock_minimo")
            .eq("activo", true);

    if (filtroEstacionLectura()) {

        consultaReporte =
            consultaReporte.eq("estacion", filtroEstacionLectura());
    }

    const { data, error } =
        await consultaReporte.order("nombre");

    if (error) {

        console.error(
            "Error cargando el reporte:",
            error
        );

        tabla.innerHTML = `
            <tr>
                <td colspan="5" class="empty">
                    Error al cargar el reporte.
                </td>
            </tr>
        `;

        reporteActual = [];
        return;
    }


    if (!data || data.length === 0) {

        tabla.innerHTML = `
            <tr>
                <td colspan="5" class="empty">
                    No hay productos para mostrar.
                </td>
            </tr>
        `;

        reporteActual = [];
        return;
    }


    const costos = await obtenerCostos();


    reporteActual =
        data.map(function(producto) {

            const { estado } =
                calcularEstadoProducto(producto);

            const c = costos[producto.id];

            const costoUnit = c ? Number(c.costo_unitario) : 0;

            return {
                producto: producto.nombre,
                cantidad: producto.stock_actual,
                estado: estado,
                costo: costoUnit,
                valor: Number(producto.stock_actual) * costoUnit
            };
        });


    tabla.innerHTML = "";

    data.forEach(function(producto, indice) {

        const item = reporteActual[indice];

        const { estado, clase } =
            calcularEstadoProducto(producto);

        const fila =
            document.createElement("tr");

        fila.innerHTML = `

            <td><strong>${producto.nombre}</strong></td>

            <td>${producto.stock_actual}</td>

            <td class="${clase}">${estado}</td>

            <td>${formatoPeso(item.costo)}</td>

            <td>${formatoPeso(item.valor)}</td>

        `;

        tabla.appendChild(fila);
    });
}


// ========================================
// EXPORTAR REPORTE A EXCEL
// ========================================

const btnExportarExcel =
    document.getElementById("btn-exportar-excel");

if (btnExportarExcel) {

    btnExportarExcel.addEventListener("click", function() {

        if (!window.XLSX) {

            alert(
                "No se pudo cargar la librería de Excel. Revisa tu conexión."
            );

            return;
        }

        if (reporteActual.length === 0) {

            alert("No hay datos para exportar todavía.");
            return;
        }


        const filas =
            reporteActual.map(function(item) {

                const fila = {
                    Producto: item.producto,
                    Cantidad: item.cantidad,
                    Estado: item.estado
                };

                // Los costos solo los ven master y admin
                if (puedeVerCostos()) {
                    fila["Costo unitario"] = item.costo;
                    fila["Valor total"] = item.valor;
                }

                return fila;
            });

        const hoja =
            XLSX.utils.json_to_sheet(filas);

        const libro =
            XLSX.utils.book_new();

        XLSX.utils.book_append_sheet(
            libro, hoja, "Inventario"
        );

        const fechaArchivo =
            new Date()
                .toISOString()
                .slice(0, 10);

        XLSX.writeFile(
            libro,
            `reporte-inventario-${fechaArchivo}.xlsx`
        );
    });
}


// ========================================
// ENVIAR REPORTE POR CORREO
// ========================================

const btnEnviarReporte =
    document.getElementById("btn-enviar-reporte");

const modalEnviarReporte =
    document.getElementById("modal-enviar-reporte");

const enviarReporteForm =
    document.getElementById("enviar-reporte-form");


async function cargarCorreosGuardados() {

    const datalist =
        document.getElementById(
            "reportes-correos-guardados"
        );

    if (!datalist) return;

    const { data, error } =
        await supabaseClient
            .from("correos_reportes")
            .select("email")
            .order("usado_en", { ascending: false });

    if (error) {

        console.error(
            "Error cargando correos guardados:",
            error
        );

        return;
    }

    datalist.innerHTML = "";

    (data || []).forEach(function(fila) {

        const opcion =
            document.createElement("option");

        opcion.value = fila.email;

        datalist.appendChild(opcion);
    });
}


async function guardarCorreoUsado(email) {

    const { error } =
        await supabaseClient
            .from("correos_reportes")
            .upsert(
                { email: email, usado_en: new Date().toISOString() },
                { onConflict: "email" }
            );

    if (error) {

        console.error(
            "Error guardando el correo:",
            error
        );
    }
}


function construirTablaHtmlReporte() {

    // EmailJS limita las variables a 50 KB: se usa HTML compacto
    // (sin estilos en cada celda) y se corta si aun así fuera muy largo.
    const LIMITE = 42000;

    function esc(t) {

        return String(t)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
    }

    // Se envía el inventario completo; los productos con stock bajo
    // o agotados van primero.
    const items =
        reporteActual.slice().sort(function(x, y) {
            const px = x.estado === "Normal" ? 1 : 0;
            const py = y.estado === "Normal" ? 1 : 0;
            return px - py;
        });

    if (items.length === 0) {

        return "<p>No hay productos para mostrar por el momento.</p>";
    }

    const cabecera =
        "<table border=\"1\" cellpadding=\"5\" cellspacing=\"0\" " +
        "style=\"border-collapse:collapse;font-family:sans-serif;font-size:13px;\">" +
        "<tr><th align=\"left\">Producto</th>" +
        "<th align=\"left\">Cantidad</th>" +
        "<th align=\"left\">Costo</th></tr>";

    let filasHtml = "";

    let incluidos = 0;

    for (let i = 0; i < items.length; i++) {

        const item = items[i];

        const fila =
            "<tr><td>" + esc(item.producto) + "</td><td>" +
            esc(item.cantidad) + "</td><td>$" +
            Number(item.costo || 0).toLocaleString("es-CL") +
            "</td></tr>";

        if (cabecera.length + filasHtml.length + fila.length > LIMITE) break;

        filasHtml += fila;

        incluidos++;
    }

    let nota = "";

    if (incluidos < items.length) {

        nota =
            "<p>... y " + (items.length - incluidos) +
            " productos más (ver el inventario completo en el panel).</p>";
    }

    return cabecera + filasHtml + "</table>" + nota;
}


if (btnEnviarReporte) {

    btnEnviarReporte.addEventListener(
        "click",
        async function() {

            if (reporteActual.length === 0) {

                alert("No hay datos para enviar todavía.");
                return;
            }

            document.getElementById(
                "reporte-mensaje"
            ).textContent = "";

            enviarReporteForm.reset();

            await cargarCorreosGuardados();

            modalEnviarReporte.classList.remove("hidden");
        }
    );
}


if (enviarReporteForm) {

    enviarReporteForm.addEventListener(
        "submit",
        async function(event) {

            event.preventDefault();

            const mensaje =
                document.getElementById(
                    "reporte-mensaje"
                );

            const email =
                document.getElementById(
                    "reporte-email"
                ).value.trim();

            if (!email) return;

            if (!window.emailjs) {

                mensaje.textContent =
                    "No se pudo cargar EmailJS.";

                return;
            }

            if (
                EMAILJS_SERVICE_ID.indexOf("PEGA_AQUI") === 0 ||
                EMAILJS_TEMPLATE_ID.indexOf("PEGA_AQUI") === 0
            ) {

                mensaje.textContent =
                    "Falta configurar EmailJS (Service ID / Template ID) en app.js.";

                return;
            }

            mensaje.textContent =
                "Enviando...";


            try {

                await emailjs.send(
                    EMAILJS_SERVICE_ID,
                    EMAILJS_TEMPLATE_ID,
                    {
                        to_email: email,
                        mensaje_html: construirTablaHtmlReporte(),
                        fecha: new Date().toLocaleDateString("es-CL")
                    }
                );

                await guardarCorreoUsado(email);

                mensaje.textContent =
                    "¡Reporte enviado correctamente!";

                setTimeout(function() {

                    modalEnviarReporte.classList.add("hidden");

                }, 900);

            } catch (err) {

                console.error(
                    "Error enviando el reporte:",
                    err
                );

                const detalle =
                    (err && (err.text || err.message)) ||
                    "sin detalle";

                mensaje.textContent =
                    "Error al enviar el correo (" +
                    detalle +
                    ").";
            }
        }
    );
}


// ========================================
// 86 (LO QUE FALTA O SE ACABA)
// ========================================

const form86 =
    document.getElementById("form-86");

const input86 =
    document.getElementById("input-86");

const lista86 =
    document.getElementById("lista-86");

const mensaje86 =
    document.getElementById("mensaje-86");

const badge86 =
    document.getElementById("badge-86");


function actualizarBadge86(cantidad) {

    refrescarPizarrasInicio();

    if (!badge86) return;

    badge86.textContent = cantidad;

    badge86.classList.toggle(
        "hidden",
        cantidad === 0
    );
}


async function cargar86() {

    if (!lista86) return;

    const { data, error } =
        await supabaseClient
            .from("ochenta_y_seis")
            .select("id, nombre, created_at")
            .in("estacion", filtroEstacionLectura() ? [filtroEstacionLectura()] : ["barra", "cocina"])
            .order("created_at", { ascending: false });


    if (error) {

        console.error(
            "Error cargando 86:",
            error
        );

        if (mensaje86) {

            mensaje86.textContent =
                "No se pudo cargar la pizarra. " +
                "¿Está creada la tabla ochenta_y_seis en Supabase?";
        }

        return;
    }


    if (mensaje86) mensaje86.textContent = "";

    lista86.innerHTML = "";

    actualizarBadge86(data.length);


    if (data.length === 0) {

        const vacio = document.createElement("p");

        vacio.className = "pizarra-vacio";

        vacio.textContent =
            "No hay nada en 86 por ahora.";

        lista86.appendChild(vacio);

        return;
    }


    data.forEach(function(item) {

        const tarjeta = document.createElement("div");

        tarjeta.className = "pizarra-item";

        const texto = document.createElement("div");

        const nombre = document.createElement("span");

        nombre.className = "pizarra-item-nombre";

        nombre.textContent = item.nombre;

        const hora = document.createElement("span");

        hora.className = "pizarra-item-hora";

        hora.textContent =
            new Date(item.created_at).toLocaleString(
                "es-CL",
                {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit"
                }
            );

        texto.appendChild(nombre);
        texto.appendChild(hora);

        const borrar = document.createElement("button");

        borrar.type = "button";

        borrar.className = "pizarra-borrar";

        borrar.setAttribute("aria-label", "Borrar");

        borrar.innerHTML = "&times;";

        borrar.addEventListener("click", function() {

            borrar86(item.id);
        });

        tarjeta.appendChild(texto);
        tarjeta.appendChild(borrar);

        lista86.appendChild(tarjeta);
    });
}


async function borrar86(id) {

    const { error } =
        await supabaseClient
            .from("ochenta_y_seis")
            .delete()
            .eq("id", id);


    if (error) {

        console.error(
            "Error borrando 86:",
            error
        );

        alert("No se pudo borrar el 86.");

        return;
    }


    await cargar86();
}


if (form86) {

    form86.addEventListener(
        "submit",
        async function(e) {

            e.preventDefault();

            const nombre = input86.value.trim();

            if (!nombre) return;


            const { error } =
                await supabaseClient
                    .from("ochenta_y_seis")
                    .insert({ nombre: nombre, estacion: estacionDelCargo() || "barra" });


            if (error) {

                console.error(
                    "Error agregando 86:",
                    error
                );

                mensaje86.textContent =
                    "No se pudo agregar el 86.";

                return;
            }


            input86.value = "";

            input86.focus();

            await cargar86();
        }
    );


    // Contador del botón al abrir el dashboard,
    // y refresco cada 30 s para que el número esté al día
    cargar86();
    setInterval(cargar86, 30000);
}

// ========================================
// 101 (LO QUE HAY EN EXCESO Y HAY QUE VENDER MÁS)
// ========================================

const form101 =
    document.getElementById("form-101");

const input101 =
    document.getElementById("input-101");

const lista101 =
    document.getElementById("lista-101");

const mensaje101 =
    document.getElementById("mensaje-101");

const badge101 =
    document.getElementById("badge-101");


function actualizarBadge101(cantidad) {

    refrescarPizarrasInicio();

    if (!badge101) return;

    badge101.textContent = cantidad;

    badge101.classList.toggle(
        "hidden",
        cantidad === 0
    );
}


async function cargar101() {

    if (!lista101) return;

    const { data, error } =
        await supabaseClient
            .from("ciento_uno")
            .select("id, nombre, created_at")
            .in("estacion", filtroEstacionLectura() ? [filtroEstacionLectura()] : ["barra", "cocina"])
            .order("created_at", { ascending: false });


    if (error) {

        console.error(
            "Error cargando 101:",
            error
        );

        if (mensaje101) {

            mensaje101.textContent =
                "No se pudo cargar la pizarra 101. " +
                "¿Está creada la tabla ciento_uno en Supabase?";
        }

        return;
    }


    if (mensaje101) mensaje101.textContent = "";

    lista101.innerHTML = "";

    actualizarBadge101(data.length);


    if (data.length === 0) {

        const vacio = document.createElement("p");

        vacio.className = "pizarra-vacio";

        vacio.textContent =
            "No hay nada en 101 por ahora.";

        lista101.appendChild(vacio);

        return;
    }


    data.forEach(function(item) {

        const tarjeta = document.createElement("div");

        tarjeta.className = "pizarra-item";

        const texto = document.createElement("div");

        const nombre = document.createElement("span");

        nombre.className = "pizarra-item-nombre";

        nombre.textContent = item.nombre;

        const hora = document.createElement("span");

        hora.className = "pizarra-item-hora";

        hora.textContent =
            new Date(item.created_at).toLocaleString(
                "es-CL",
                {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit"
                }
            );

        texto.appendChild(nombre);
        texto.appendChild(hora);

        const borrar = document.createElement("button");

        borrar.type = "button";

        borrar.className = "pizarra-borrar";

        borrar.setAttribute("aria-label", "Borrar");

        borrar.innerHTML = "&times;";

        borrar.addEventListener("click", function() {

            borrar101(item.id);
        });

        tarjeta.appendChild(texto);
        tarjeta.appendChild(borrar);

        lista101.appendChild(tarjeta);
    });
}


async function borrar101(id) {

    const { error } =
        await supabaseClient
            .from("ciento_uno")
            .delete()
            .eq("id", id);


    if (error) {

        console.error(
            "Error borrando 101:",
            error
        );

        alert("No se pudo borrar el 101.");

        return;
    }


    await cargar101();
}


if (form101) {

    form101.addEventListener(
        "submit",
        async function(e) {

            e.preventDefault();

            const nombre = input101.value.trim();

            if (!nombre) return;


            const { error } =
                await supabaseClient
                    .from("ciento_uno")
                    .insert({ nombre: nombre, estacion: estacionDelCargo() || "barra" });


            if (error) {

                console.error(
                    "Error agregando 101:",
                    error
                );

                mensaje101.textContent =
                    "No se pudo agregar el 101.";

                return;
            }


            input101.value = "";

            input101.focus();

            await cargar101();
        }
    );


    // Contador del botón al abrir el dashboard,
    // y refresco cada 30 s para que el número esté al día
    cargar101();
    setInterval(cargar101, 30000);
}


// Botones flotantes: abren y minimizan las pizarras 86 y 101
// (app.js carga antes que los botones en dashboard.html, por eso se espera al DOM)
document.addEventListener("DOMContentLoaded", function() {

    const pizarras = [
        { id: "p86", cargar: cargar86, input: input86 },
        { id: "p101", cargar: cargar101, input: input101 }
    ];

    function cerrarTodas() {
        pizarras.forEach(function(p) {
            const panel = document.getElementById(p.id + "-panel");
            const boton = document.getElementById(p.id + "-boton");
            if (!panel || !boton) return;
            panel.hidden = true;
            boton.classList.remove("abierto");
            boton.setAttribute("aria-expanded", "false");
        });
    }

    pizarras.forEach(function(p) {
        const boton = document.getElementById(p.id + "-boton");
        const panel = document.getElementById(p.id + "-panel");
        const minimizar = document.getElementById(p.id + "-minimizar");
        if (!boton || !panel) return;

        function alternar(abrir) {
            cerrarTodas();
            if (!abrir) return;
            panel.hidden = false;
            boton.classList.add("abierto");
            boton.setAttribute("aria-expanded", "true");
            p.cargar();
            if (p.input) p.input.focus();
        }

        boton.addEventListener("click", function() {
            alternar(panel.hidden);
        });
        if (minimizar) {
            minimizar.addEventListener("click", function() {
                alternar(false);
            });
        }
    });

    document.addEventListener("keydown", function(e) {
        if (e.key === "Escape") cerrarTodas();
    });
});

// ========================================
// USUARIOS (SOLO MASTER)
// ========================================

async function cargarUsuarios() {

    const tabla =
        document.getElementById("usuarios-tabla");

    const mensaje =
        document.getElementById("usuarios-mensaje");

    if (!tabla) return;

    mensaje.textContent = "";

    tabla.innerHTML = `
        <tr>
            <td colspan="3" class="empty">
                Cargando usuarios...
            </td>
        </tr>
    `;

    const { data, error } =
        await supabaseClient
            .from("perfiles")
            .select("id, email, rol, created_at")
            .order("created_at");

    if (error) {

        console.error(
            "Error cargando usuarios:",
            error
        );

        tabla.innerHTML = `
            <tr>
                <td colspan="3" class="empty">
                    No se pudieron cargar los usuarios.
                </td>
            </tr>
        `;

        return;
    }

    // Los que esperan cargo van primero
    data.sort(function(a, b) {

        return (a.rol ? 1 : 0) - (b.rol ? 1 : 0);
    });

    tabla.innerHTML = "";

    data.forEach(function(usuario) {

        const fila = document.createElement("tr");

        const celdaCorreo = document.createElement("td");

        celdaCorreo.textContent =
            usuario.email || "(sin correo)";

        const celdaCargo = document.createElement("td");

        const celdaAccion = document.createElement("td");

        if (usuario.rol === "master") {

            celdaCargo.textContent = "Master";

            celdaAccion.textContent = "—";

        } else {

            const selector =
                document.createElement("select");

            [
                ["", "Pendiente"],
                ["admin", "Admin"],
                ["cocina", "Cocina"],
                ["barra", "Barra"],
                ["cocina_babilonia", "Cocina Babilonia"],
                ["barra_babilonia", "Barra Babilonia"]
            ].forEach(function(opcion) {

                const o = document.createElement("option");

                o.value = opcion[0];

                o.textContent = opcion[1];

                selector.appendChild(o);

            });

            selector.value = usuario.rol || "";

            celdaCargo.appendChild(selector);

            const guardar =
                document.createElement("button");

            guardar.type = "button";

            guardar.className = "btn-action btn-edit";

            guardar.textContent = "Guardar";

            guardar.addEventListener("click", function() {

                guardarCargo(usuario.id, selector.value);
            });

            celdaAccion.appendChild(guardar);
        }

        fila.appendChild(celdaCorreo);
        fila.appendChild(celdaCargo);
        fila.appendChild(celdaAccion);

        tabla.appendChild(fila);
    });
}


async function guardarCargo(id, rol) {

    const mensaje =
        document.getElementById("usuarios-mensaje");

    const { data, error } =
        await supabaseClient
            .from("perfiles")
            .update({ rol: rol || null })
            .eq("id", id)
            .select();

    if (error || !data || data.length === 0) {

        console.error(
            "Error guardando cargo:",
            error
        );

        mensaje.textContent =
            "No se pudo guardar el cargo.";

        return;
    }

    await cargarUsuarios();

    mensaje.textContent = "Cargo actualizado.";
}
