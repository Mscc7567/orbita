# Órbita

Tablero en vivo para ver trabajar a varios modelos de IA en un mismo proyecto: qué hace cada uno, cuánto tarda y qué falló. El diseño y las decisiones son míos; el código lo escribí con ayuda de asistentes de IA.

![Órbita con un proyecto de ejemplo](docs/captura.jpg)

*Datos inventados para la captura.*

## Qué muestra
- Una tarjeta por modelo, con su estado, su tarea y su tiempo.
- La etapa del proyecto y las preguntas que esperan respuesta.
- Avance de simulaciones (Fluent y Mechanical), entrenamientos y flujos de n8n.
- Hallazgos de auditoría por gravedad.

Solo lee los archivos del proyecto y escucha en `127.0.0.1`. Si un dato no existe, no aparece.

## Uso (Windows, Node.js y Microsoft Edge)
```powershell
node panel.js abrir "C:\ruta\proyecto" claude
node panel.js nota "C:\ruta\proyecto" claude "Verificando la fuente 3 de 12"
node panel.js correr "C:\ruta\proyecto" codex -- <programa> <argumentos>
```

## Versiones
La actual está en la raíz. Las anteriores están en `versiones/`, tal como se conservaron; algunas no incluyen su propio `panel.js`.

| Carpeta | Copia del | Cambio |
|---|---|---|
| `0-terminal` | 8-dic-2026 | Paneles en Windows Terminal, antes de Órbita |
| `1-primera-orbita` | 13-dic-2026 | Primera ventana conservada |
| `2-actividad` | 13-dic-2026 | Versión intermedia del mismo día |
| `3-instancias` | 18-dic-2026 | Galaxia en movimiento y un nodo por instancia |
| `4-helium` | 24-dic-2026 | Se añade el modelo Helium |
| `5-auditoria` | 24-dic-2026 | Hallazgos de auditoría |
| `6-web-agujero-negro` | 24-dic-2026 | Paso a la web, con un agujero negro central |
| raíz | 24-dic-2026 | Versión web actual, con simulaciones, entrenamientos y flujos |

## Créditos
Dirección, orquestación y decisiones: Mauricio Salazar Ccama, con Claude (Anthropic) como coordinador de los modelos. Gemini (Google) propuso la idea de la órbita, Codex (OpenAI) programó la primera versión y Claude desarrolló las siguientes y la versión web.
