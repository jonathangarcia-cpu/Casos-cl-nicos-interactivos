# Casos Clínicos Interactivos

Plataforma de casos clínicos interactivos, estilo NEJM Interactive Medical Cases, para la Academia de Fisiopatología del CUCS (Universidad de Guadalajara). El responsable es el Dr. Jonathan García, médico internista y docente; no es programador. Explícale los cambios en español claro y, cuando haya que tocar Supabase o Vercel, guíalo paso a paso por la interfaz web.

## Arquitectura

- Sitio estático sin paso de compilación: HTML, CSS y JavaScript sin frameworks. Se publica en Vercel tal cual (Framework Preset: Other).
- Supabase como base de datos (PostgreSQL), autenticación del docente (correo y contraseña) y almacenamiento de imágenes (bucket público `imagenes-casos`).
- `supabase-js` 2.45.4 se carga desde jsDelivr con versión fija. No cambies a `@latest`.
- Toda la interfaz está en español de México, con tuteo para el alumno.

| Archivo | Contenido |
|---|---|
| `supabase.sql` | Esquema completo, RLS, funciones y bucket. Idempotente: se puede volver a ejecutar sin perder datos |
| `common.js` | Conexión, utilidades, etiquetas, generación de la reflexión y la clase `Reproductor`, que pinta el caso para el alumno, la vista previa y la revisión del docente |
| `monitor.js` | Monitor de signos vitales animado (ECG, pletismografía, respiración, PANI, temperatura). Lee `paciente.vitales` ya acumulados y el ritmo de `etapas[].ficha.monitor`; no consulta al servidor |
| `ilustraciones.js` | Íconos de línea, íconos de la tarjeta de cada caso, insignias y el paciente ilustrado (SVG) cuya expresión cambia con la gravedad de los signos vitales |
| `tema.js` | Modo claro u oscuro y letra grande, elegidos por el usuario y guardados en `localStorage` (`cc_apariencia`). Se carga en `<head>` y pone `data-tema` y `data-letra` en `<html>` |
| `logo-udg.png`, `logo-cucs.png` | Escudos institucionales con fondo transparente (barra superior y pantalla de entrada) |
| `alumno.js` + `index.html` | Entrada con clave de grupo, código y PIN; lista de casos; reproductor |
| `panel.js` + `panel.html` | Panel docente: casos y grupos en tarjetas, editor por etapas, tablero de resultados (indicadores, distribución de puntajes, avance, promedio por nivel, insignias, alumnos que requieren atención, decisiones dañinas más frecuentes, preguntas más difíciles, tabla con búsqueda y filtros), retroalimentación, CSV. Todo se calcula en el navegador a partir de `cc_resultados` y `cc_estadisticas` |
| `styles.css` | Estilos compartidos. Colores institucionales (azul y oro UdeG, verde CUCS). El modo oscuro se activa con `:root[data-tema="oscuro"]`, no con `prefers-color-scheme` |
| `config.js` | URL y clave pública de Supabase. Nunca pongas aquí la clave `service_role` |
| `vercel.json` | Encabezados de seguridad. `panel.html` no se puede incrustar en otra página; `index.html` sí (Moodle la incrusta), así que no le pongas `X-Frame-Options` |
| `casos/*.json` | Casos listos para importar desde el panel |
| `actualizaciones/*.sql` | Parches idempotentes para instalaciones anteriores; uno por cambio de esquema |

## Reglas de diseño que no se deben romper

1. **La calificación vive solo en SQL.** `cc_calificar` califica una respuesta y `cc_vista` arma lo que el alumno puede ver. La vista previa del panel llama a esas mismas funciones vía RPC. No dupliques la lógica de calificación en JavaScript.
2. **El alumno nunca recibe claves de respuesta antes de contestar.** `cc_sanear` quita `valor`, `justificacion`, `consecuencia`, el orden correcto de la priorización y los datos de la dosis. Cualquier campo nuevo con información de la respuesta debe quitarse también ahí.
3. **Los alumnos no tienen cuenta.** Solo usan las funciones `SECURITY DEFINER` de la sección 5 de `supabase.sql`, con un `token` que reciben de `cc_entrar`. El rol `anon` no tiene acceso a ninguna tabla. Las tablas solo se leen con RLS para quien esté en `docentes` (`es_docente()`).
4. **La primera respuesta es definitiva.** `respuestas` tiene `unique (intento_id, pregunta_id)`.
5. **Cada intento guarda una copia del caso** (`intentos.contenido`) al empezar. Editar un caso no afecta a quien ya inició.
6. **Un cambio de esquema se entrega dos veces**: dentro de `supabase.sql` y como parche nuevo en `actualizaciones/`, porque hay instalaciones en uso.
7. Un caso avanza siempre por el camino correcto. Una opción equivocada puede mostrar una `consecuencia`, pero después el caso continúa igual para todos, para que los resultados sean comparables.
8. Al cambiar `supabase.sql`, mantenlo idempotente (`create or replace`, `if not exists`, `drop policy if exists`) y recuerda los `grant execute` explícitos al final: la sección 7 revoca todo por defecto.
9. **El orden de las opciones se mezcla en SQL.** `cc_mezclar(pregunta, titulo_del_caso)` ordena las opciones de `unica`, `monitoreo`, `indicaciones` y `estudios` por `md5(titulo|id_pregunta|id_opcion)`. `cc_vista` la aplica antes y después de contestar y `cc_estadisticas` también, para que el alumno, la vista previa y las estadísticas vean el mismo orden (y la misma letra). El editor conserva el orden del autor. La priorización se mezcla aparte en `cc_sanear`.

10. **Seguridad en la página.** Todo texto que venga de un alumno (nombre, código, textos, reflexión) se pinta con `esc()`. La sesión del alumno en `localStorage` caduca tras 3 horas sin actividad (`alumno.js`). El CSV antepone `'` a las celdas de texto que empiezan con `= + - @` para que Excel no las ejecute como fórmula.

## Formato de un caso (`casos.contenido`)

```json
{
  "version": 1,
  "titulo": "…", "materia": "Terapéutica Médica", "introduccion": "…",
  "icono": "opcional: corazon | pulmon | rinon | cerebro | microbio | gota | higado | estetoscopio",
  "objetivos": ["…"], "tiempo_min": 35,
  "dominios": ["Transmisión sináptica", "…"],
  "ajustes": { "confianza": true },
  "paciente": {
    "descripcion": "…", "nombre": "opcional", "sexo": "h | m (opcional)", "edad": 71,
    "vitales": [{ "nombre": "FC", "valor": "52", "unidad": "lpm", "alerta": true }],
    "labs": [{ "nombre": "Potasio", "valor": "7.2", "unidad": "mEq/L", "ref": "3.5–5.0", "alerta": true }],
    "medicamentos": ["Enalapril 10 mg cada 12 h"]
  },
  "etapas": [{
    "id": "e1",
    "tipo": "presentacion | historia | exploracion | estudios | diagnostico | terapeutica | evolucion | desenlace",
    "titulo": "…", "momento": "opcional: Urgencias · 08:40", "texto": "Párrafos separados por línea en blanco; **negritas**; líneas con guion = lista",
    "imagenes": [{ "url": "https://…", "pie": "…" }],
    "ficha": { "vitales": [], "labs": [], "medicamentos": ["opcional: reemplaza la lista completa"],
               "monitor": { "ritmo": "sinusal | fa | flutter | tv | fv | asistolia", "ecg": "ninguna | st_elevado | st_deprimido | t_picudas | t_invertidas | qrs_ancho" } },
    "texto_libre": { "tipo": "hipotesis | plan | prediccion | explicacion", "indicacion": "…" },
    "preguntas": [ … ]
  }],
  "cierre": {
    "diagnostico": "…", "fisiopatologia": "…", "plan": "…", "epilogo": "…",
    "puntos_clave": [], "puntos_diagnosticos": [], "puntos_terapeuticos": [], "referencias": [],
    "reflexion": ["preguntas propias del docente"], "reflexion_errores": false
  }
}
```

En `ficha`, una fila con el mismo `nombre` que una existente la reemplaza; si no existe, se agrega.

El monitor reconoce por nombre FC, TA/PA, PAM, FR, SpO₂/SatO₂ y Temp.; el resto de los signos va a «Otros parámetros». `ficha.monitor` se hereda a las etapas siguientes hasta que otra lo cambie (vacío = sin cambio). Sin ritmo indicado se usa sinusal, o FA si la unidad de la FC dice «irregular». El monitor solo aparece si hay FC, SpO₂ o TA. `cc_merge_ficha` no copia `monitor` a `paciente`, por eso se lee de las etapas visibles.

`dominios` define los niveles del desglose del puntaje; si falta, se usan los cuatro de clínica. `ajustes.confianza` pide al alumno declarar su seguridad antes de cada respuesta, que se guarda dentro de `respuestas.respuesta.confianza` y alimenta la tabla de calibración. `cierre.reflexion` sustituye las preguntas automáticas; con `reflexion_errores: false` no se agregan las preguntas sobre errores, y con `true` sí. Si `reflexion_errores` no viene, se agregan solo cuando el caso no trae preguntas propias (así se comportaban los casos anteriores al 7 de diciembre). Sin preguntas de error no se pide el tipo de error, y el resumen "errores que reconocen" de Resultados queda vacío para ese caso.

Campos comunes de cada pregunta: `id`, `tipo`, `dominio` (uno de `dominios`, o `diagnostico | fisiopatologia | terapeutica | seguimiento`), `puntos` (peso, por defecto 1), `enunciado`, `explicacion`, `referencia`. Según el tipo:

| `tipo` | Campos propios | Calificación |
|---|---|---|
| `unica`, `monitoreo` | `opciones[{id, texto, valor: optima/aceptable/suboptima/danina, justificacion, referencia, consecuencia?}]`, `credito_aceptable` (0.5) | 1, crédito, 0, 0 + alerta |
| `indicaciones` | `opciones[{… valor: indicada/innecesaria/danina}]`, `penalizacion_innecesaria` (0.25) | (indicadas marcadas − dañinas − pen × innecesarias) / total de indicadas, acotado a 0–1 |
| `estudios` | iguales a `indicaciones`; solo cambian las etiquetas que ve el usuario (oportuno / innecesario / riesgoso) | idéntica a `indicaciones` |
| `priorizacion` | `elementos[{id, texto, justificacion}]` en el orden correcto | proporción en su lugar |
| `dosis` | `dosis{correcta, unidad, tolerancia, danino_menor, danino_mayor, calculo, consecuencia?}` | 1 si está dentro de la tolerancia; alerta si cruza un límite |

`perla` (opcional, en cualquier pregunta) es una frase para recordar que se muestra en dorado después de responder; `cc_sanear` no la incluye, así que el alumno no la ve antes de contestar.

`momento` aparece arriba del título de la etapa y como transición breve al llegar a ella. `icono` elige el dibujo de la tarjeta en la lista del alumno; si falta, se deduce del título. `paciente.sexo` y `paciente.edad` dibujan al paciente; si faltan, se leen de la descripción («Hombre de 71 años…»). `cc_vista` devuelve `paciente_inicial` (el `paciente` del caso tal cual) para el perfil y para la tendencia de los laboratorios desde el ingreso.

Las **insignias** (`sin_danos`, `calibrado`, `excelencia`, `reflexion`) las calcula `cc_insignias(intento)` en SQL y no afectan la calificación. Las devuelven `cc_mis_casos`, `cc_vista_intento` y `cc_resultados` (para la tabla del panel, desde la actualización 05); `cc_mis_casos` también devuelve `etapa`, `total_etapas` e `icono` para la lista del alumno.

`consecuencia` tiene la forma `{ "titulo": "Al día siguiente", "texto": "…" }`. Los `id` deben ser únicos dentro del caso (etapas y preguntas).

## Funciones RPC

- Alumno (`anon`): `cc_entrar`, `cc_mis_casos`, `cc_estado`, `cc_texto`, `cc_responder`, `cc_reflexion`.
- Docente (`authenticated` + `es_docente()`): `cc_resultados`, `cc_estadisticas`, `cc_detalle`, y para la vista previa `cc_vista` y `cc_calificar`.
- Internas, sin permiso externo: `cc_vista_intento`, `cc_distribucion`, `cc_actualizar_intento`, `cc_alumno`, entre otras.

## Pruebas

No hay pruebas dentro del repositorio. Para probar cambios en SQL, usa un PostgreSQL local con los roles `anon`, `authenticated` y `authenticator`, el esquema `extensions` con `pgcrypto`, y stubs mínimos de `auth.jwt()` y `storage.buckets` / `storage.objects`. Ejecuta `supabase.sql` dos veces para confirmar que es idempotente. Para la interfaz, PostgREST con un JWT de rol `anon` como clave pública, más un pequeño servidor que imite `/auth/v1/token` y `/storage/v1/object`.

Antes de entregar un cambio, recorre al menos: inicio de sesión del docente, vista previa de un caso, alumno que responde los cinco tipos de pregunta, reflexión, respuesta del docente y vista en un ancho de 390 px.

## Publicación

- En producción desde noviembre de 2026: alumnos en https://casos-clinicos-cucs.vercel.app/ y panel en `/panel.html`.
- Supabase: proyecto `pepiflwnfqreoucklhjn`, con clave pública de tipo `sb_publishable_`. `supabase.sql` ya se ejecutó allí.
- GitHub → Vercel: Vercel publica desde el repositorio **público** `jonathangarcia-cpu/Casos-cl-nicos-interactivos` (rama `main`); cada cambio que se sube ahí se publica solo. Existe otro repositorio privado `casos-clinicos` que Vercel **no** usa. El docente sube los archivos desde la web de GitHub. Las carpetas (como `actualizaciones/`) se arrastran con Chrome.
- Como el repositorio es público y Vercel sirve todo su contenido, **no se suben ahí casos de evaluación ni guías con respuestas**: cualquiera podría leer la clave en `https://…/casos/archivo.json`. Los casos se importan desde el panel sin subirlos.
- Los cambios a `supabase.sql` se aplican pegando el archivo completo en el SQL Editor de Supabase. El aviso "destructive operations" es esperado por los `drop policy if exists` y el `revoke`.

## Pendientes conocidos

- Proponer con IA un borrador de retroalimentación para cada reflexión, que el docente revise antes de enviarlo. Requiere una clave de la API de Anthropic, que se usaría desde una función del servidor (Supabase Edge Function), nunca desde el navegador.
- Las referencias del caso de demostración deben verificarse.
