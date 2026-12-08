# Casos Clínicos Interactivos · Guía de publicación

Academia de Fisiopatología · CUCS · Universidad de Guadalajara

La plataforma tiene dos páginas:

- **La página del alumno** (`index.html`): el alumno entra con la clave de su grupo, recorre el caso por etapas, toma decisiones diagnósticas y terapéuticas, recibe retroalimentación inmediata y, al final, escribe su reflexión.
- **El panel docente** (`panel.html`): usted crea y edita casos, arma grupos, asigna casos con fechas, ve los resultados y responde las reflexiones.

Igual que en la Expo, **Supabase** guarda la información y **Vercel** publica las páginas. Ambos son gratuitos para este uso. Calcule unos 40 minutos la primera vez.

## Archivos del paquete

| Archivo | Para qué sirve |
|---|---|
| `index.html` y `alumno.js` | Página del alumno |
| `panel.html` y `panel.js` | Panel docente con el editor de casos |
| `common.js` | Lo que comparten ambas páginas: conexión y reproductor del caso |
| `styles.css` | El diseño |
| `config.js` | Los dos datos de conexión de **su** proyecto de Supabase (paso 5) |
| `supabase.sql` | La base de datos completa; se ejecuta una vez en Supabase |
| `casos/demo-hiperpotasemia.json` | Caso de demostración que usa los cinco tipos de pregunta |
| `casos/miastenia-gravis-fisiologia.json` | Caso de miastenia gravis centrado en fisiología, para segundo semestre |
| `casos/ckm-sindrome-cardiorrenometabolico.json` | Caso de síndrome cardiovascular-renal-metabólico en 15 etapas, para Fisiopatología Médica |
| `actualizaciones/` | Parches de base de datos para instalaciones anteriores (ver más abajo) |
| `CLAUDE.md` | Instrucciones para seguir desarrollando el proyecto con Claude Code |

---

## Paso 1 · Crear el proyecto en Supabase

Le recomiendo un proyecto **nuevo**, separado del de la Expo, para que los datos no se mezclen. El plan gratuito permite dos proyectos activos.

1. Entre a **supabase.com** con su cuenta y pulse **New project**.
2. Nombre: `casos-clinicos`. Escriba una contraseña de base de datos y guárdela (casi no se usa, pero no se puede recuperar).
3. Región: la más cercana disponible (por ejemplo, *East US* o *West US*).
4. Pulse **Create new project** y espere uno o dos minutos.

## Paso 2 · Crear la base de datos

1. Abra el archivo `supabase.sql` en un editor de texto y baje **hasta la última sección**. Cambie `su-correo@ejemplo.com` por el correo con el que entrará al panel. Guarde el archivo.
2. En Supabase, menú izquierdo, abra **SQL Editor** y pulse **New query**.
3. Copie **todo** el contenido de `supabase.sql`, péguelo y pulse **Run**. Si Supabase pide confirmar, acepte.
4. Debe aparecer *Success. No rows returned*.

Con esto quedan creadas las tablas, las reglas de seguridad, las funciones que califican y la carpeta para las imágenes de los casos. El archivo se puede volver a ejecutar sin perder datos.

## Paso 3 · Crear su cuenta de docente

1. En Supabase abra **Authentication > Users**.
2. Pulse **Add user > Create new user**.
3. Escriba **el mismo correo** que puso en el paso 2 y una contraseña.
4. Marque **Auto Confirm User** y pulse **Create user**.

Si más adelante quiere que otro profesor use el panel, repita este paso con su correo y agréguelo en **Table Editor > docentes > Insert row**.

## Paso 4 · Subir los archivos a GitHub

1. En **github.com** pulse **+ > New repository**. Nombre: `casos-clinicos`. Puede ser *Private*. Pulse **Create repository**.
2. Pulse **uploading an existing file**.
3. Descomprima el zip en su Mac, **entre a la carpeta** y arrastre su contenido: los archivos sueltos y la carpeta `casos`. No arrastre la carpeta completa ni el zip (fue lo que causó el error 404 en la Expo).
4. Pulse **Commit changes**.

## Paso 5 · Conectar con Supabase

1. En Supabase abra **Project Settings > API** (en algunas cuentas se llama **Data API** o **API Keys**).
2. Copie la **Project URL**. Termina en `.supabase.co`. **No** debe llevar `/rest/v1` al final.
3. Copie la clave pública: **anon** o **Publishable**. Nunca la secreta (*service_role* o *Secret*).
4. En GitHub abra `config.js`, pulse el lápiz para editar y pegue ambos datos entre las comillas. Pulse **Commit changes**.

## Paso 6 · Publicar en Vercel

1. En **vercel.com** pulse **Add New > Project** e importe el repositorio `casos-clinicos`.
2. En *Framework Preset* deje **Other**. No cambie nada más y pulse **Deploy**.
3. Cuando termine, en **Settings > Domains** puede agregar una dirección corta, por ejemplo `casos-clinicos-cucs.vercel.app`.

Las dos direcciones que usará son:

- Para los alumnos: `https://su-dominio.vercel.app`
- Para usted: `https://su-dominio.vercel.app/panel.html`

## Paso 7 · Primera prueba completa

1. Abra `/panel.html` y entre con su correo y contraseña.
2. Pulse **Cargar el caso de demostración**.
3. Vaya a **Grupos**, cree un grupo de prueba y asígnele el caso.
4. Abra la página del alumno en una ventana privada, entre con la clave del grupo, un código inventado, su nombre y un PIN, y recorra el caso.
5. Regrese al panel, abra **Resultados**, seleccione al alumno de prueba y responda su reflexión.
6. Vuelva a la ventana del alumno: verá su respuesta.
7. Al terminar, borre el grupo de prueba desde **Grupos**.

---

## Cómo se usa

**Casos.** El editor tiene cuatro secciones: datos generales, paciente al inicio, etapas y cierre. La sección **Revisión** le dice qué falta antes de asignar el caso. Use **Vista previa** para recorrerlo como alumno sin guardar respuestas. Los cambios que guarde **no afectan** a los alumnos que ya empezaron: cada uno conserva la versión con la que inició.

**Etapas.** Cada etapa tiene un tipo (presentación, estudios, decisión terapéutica, evolución, etc.), un texto, imágenes opcionales y resultados que actualizan la ficha del paciente. Puede pedir que el alumno escriba algo **antes** de ver las opciones: su hipótesis diagnóstica, su plan terapéutico, su predicción de lo que va a pasar o su explicación del mecanismo. Lo que escriba reaparece en su reflexión final. Una etapa sin preguntas se muestra junto con la siguiente.

**Casos que no son de diagnóstico ni de tratamiento.** Tres ajustes permiten usar la plataforma para fisiología o ciencias básicas:

- En *Datos generales* puede definir sus propios **niveles para el desglose del puntaje** (por ejemplo, Transmisión sináptica o Excitabilidad de membrana) en lugar de los de clínica. Si lo deja vacío se usan Diagnóstico, Fisiopatología, Terapéutica y Seguimiento.
- También en *Datos generales* puede activar que el alumno indique **cuánta seguridad tiene** antes de responder cada pregunta. Al terminar, ve una tabla que compara su seguridad con sus aciertos: en rojo las preguntas en que estaba muy seguro y falló, en verde aquellas en que acertó dudando. Usted ve lo mismo en el detalle de cada alumno.
- En *Cierre del caso* puede escribir sus **propias preguntas de reflexión**, una por línea, y decidir si además quiere las preguntas automáticas sobre los errores del alumno.

**Preguntas de reflexión.** En el cierre del caso puede escribir sus propias preguntas de reflexión, una por línea. Si las escribe, el alumno contesta solo esas al terminar. Si deja el campo vacío, la plataforma arma las preguntas a partir de los errores de cada alumno.

**Orden de las opciones.** La plataforma mezcla las opciones de cada pregunta para que la respuesta correcta no quede siempre en el mismo lugar. Puede escribirlas en el orden que quiera; el alumno, la vista previa y las estadísticas muestran el mismo orden mezclado.

**Tipos de pregunta.**

- *Una sola mejor respuesta*: cada opción se clasifica como óptima, aceptable, subóptima o dañina.
- *Hoja de indicaciones*: el alumno marca todo lo que indicaría; cada opción es indicada, innecesaria o dañina.
- *Solicitud de estudios*: el alumno marca qué estudios pediría en ese momento; cada uno es oportuno, innecesario o riesgoso. Se califica igual que la hoja de indicaciones, de modo que pedir de más también cuesta.
- *Priorización*: usted escribe las intervenciones en el orden correcto y al alumno se le muestran mezcladas.
- *Dosificación*: valor correcto, unidad, tolerancia y límites que vuelven peligrosa la dosis.
- *Monitoreo y ajuste*: igual que la de una sola respuesta, pensada para la vigilancia después de tratar.

Cualquier opción puede tener una **consecuencia**: lo que le pasa al paciente si el alumno la elige. El alumno la ve y el caso continúa con el manejo adecuado, para que todos lleguen al mismo desenlace.

**Cómo se califica.**

- Óptima: puntaje completo. Aceptable: la mitad (puede cambiarlo por pregunta). Subóptima y dañina: cero.
- Hoja de indicaciones: suma por cada indicada que marcó, resta una por cada dañina y 0.25 por cada innecesaria (ajustable), dividido entre el total de indicadas.
- Priorización: proporción de elementos en su lugar.
- Dosificación: completo si cae dentro de la tolerancia.
- Cada pregunta tiene un peso en puntos. El puntaje final va de 0 a 100 y se desglosa por dominio (diagnóstico, fisiopatología, terapéutica, seguimiento). Las decisiones dañinas se reportan aparte, aunque el puntaje sea bueno.

**Grupos.** Cada grupo tiene una clave que usted comparte en clase. El alumno se registra solo la primera vez con su código, su nombre y un PIN de cuatro números. Si lo olvida, usted lo reinicia desde el grupo. Tras ocho PIN incorrectos el acceso se bloquea hasta que usted lo reinicie.

**Resultados.** Por caso y grupo: estado de cada alumno, puntaje global y por dominio, decisiones dañinas, desempeño por pregunta con la distribución de respuestas y los errores que los alumnos reconocen en sus reflexiones. **Exportar a Excel (CSV)** descarga todo, incluido el puntaje de cada pregunta. Desde el detalle de un alumno puede reiniciar su intento.

## Para tener en cuenta

- **Pausa del plan gratuito:** Supabase pausa el proyecto tras una semana sin visitas. Si la página deja de responder, entre a Supabase y pulse **Restore**.
- **Imágenes:** quedan en una dirección pública. Use solo imágenes sin datos que identifiquen al paciente. Tamaño máximo: 5 MB.
- **Caso de demostración:** sirve para conocer la plataforma. Verifique sus referencias antes de usarlo con alumnos.
- **Sin respaldo automático en el plan gratuito:** exporte sus casos (botón **Exportar**) y los resultados (CSV) al terminar cada ciclo.

## Problemas frecuentes

| Síntoma | Causa más probable | Solución |
|---|---|---|
| Vercel muestra 404 | Los archivos quedaron dentro de una subcarpeta | Vercel > Settings > Build and Deployment > Root Directory: elija la carpeta, guarde y pulse Redeploy |
| "No hay conexión con el servidor" o nada carga | La Project URL lleva `/rest/v1` o la clave está mal copiada | Revise `config.js` (paso 5) |
| "Esta cuenta no está registrada como docente" | El correo del paso 3 no coincide con el de la tabla docentes | Table Editor > docentes: corrija el correo |
| El alumno ve "No encontramos ese grupo" | La clave está mal escrita o el grupo está inactivo | Revise el grupo en el panel |
| Subí cambios a GitHub y la página no cambia | Vercel no publicó el último cambio | Vercel > Deployments > tres puntos > Redeploy |

## Si ya tenía la plataforma instalada

Si ejecutó `supabase.sql` antes del 7 de diciembre de 2026 y ahora sube esta versión de los archivos, abra **SQL Editor** en Supabase y ejecute una sola vez, y en orden, los archivos de la carpeta `actualizaciones/`: `01-predicciones-y-seguridad.sql` y `02-seleccion-de-estudios.sql`. El primero habilita las predicciones, las explicaciones y la seguridad del alumno; el segundo, la solicitud de estudios. Ninguno borra ni modifica datos: sus casos, grupos, alumnos y reflexiones se conservan. Si prefiere, puede ejecutar de nuevo el `supabase.sql` completo, que produce el mismo resultado.
