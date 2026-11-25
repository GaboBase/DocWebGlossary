# AGENTS.md — DocWeb MultiGlossary

Instrucciones estables para el desarrollo del proyecto DocWeb MultiGlossary.
Este documento define la arquitectura, comandos, límites de modalidad y requisitos de verificación.

---

## 1. Propósito del producto y modalidad intrínseca

Aplicación web estática, autónoma y offline-capable (**plataforma web standalone bajo `file://`**) para gestión de glosarios ontológicos multi-dominio y orientación de prompts técnicos. Ejecuta 100% del lado del cliente en Vanilla JS sin dependencias, sin servidores remotos, sin bases de datos en la nube, sin CDNs y con persistencia local en IndexedDB + cápsulas SHA-256 bajo el protocolo local `file://`.

De forma estrictamente separada y opcional, el repositorio provee un plugin compañero **read-only** (`docweb-glossary` / servidor stdio MCP `dwg` en `plugins/` → `dist/targets/`) que consulta el catálogo y el orientador sin tocar `app/` ni contaminar el paquete web de distribución (`npm run dist`). No convierte el producto principal en una MCP App iframe (incompatible con la persistencia IndexedDB de la SPA).

---

## 2. Arquitectura

### Dominios ontológicos (9, coexisten en una sola aplicación)

| Dominio | ID | Carpeta | Términos |
|---------|----|---------|----------|
| Producción Audiovisual & Terminología de Video | `audiovisual-production` | `AudiovisualProduction/` | 212 |
| Ingeniería de Software & Ontología de Sistemas | `software-engineering-ontology` | `SoftwareEngineeringOntology/` | 30 |
| Arquitectura de Agentes & Sistemas Multiagente | `agent-architecture` | `AgentArchitecture/` | 14 |
| Ingeniería de Prompts | `prompt-engineering` | `PromptEngineering/` | 12 |
| Ingeniería de Software Aumentada por IA | `ai-augmented-engineering` | `AIAugmentedEngineering/` | 11 |
| Render & Animación 3D | `render-3d-animations` | `Render-3D-Animations/` | 10 |
| Video, Imagen & Gráficos Digitales | `video-image` | `VideoImage/` | 10 |
| IA Generativa & Modelos Multimodales para Medios | `generative-ai-media` | `GenerativeAIMedia/` | 10 |
| Sistemas RAG, Bases de Datos Vectoriales & Recuperación Semántica | `rag-and-vector-knowledge` | `RAGAndVectorKnowledge/` | 8 |

**Total: 317 términos canónicos** en **18 archivos JSON fuente** (`<Dominio>/data/glossary.json` + `<Dominio>/data/terms.json`).

### Módulos de runtime web (Vanilla JS, cero dependencias)

- `index.html` — SPA, CSP estricta (`default-src 'self'; script-src 'self'`), scripts/links locales
- `app/css/app.css` — sistema de diseño
- `app/js/app.js` — controlador UI, renderizado sanitizado, enrutador hash, composición interdominio (B-10), eventos delegados (CSP-safe)
- `app/js/semantic-engine.js` — motor ontológico, JSON-LD, diagramas SVG y grafo semántico interactivo (B-10)
- `app/js/prompt-orientator.js` — orientador de prompts técnicos (33 productos)
- `app/js/storage.js` — IndexedDB con fallback RAM, cápsulas SHA-256

### Contratos públicos de JavaScript (preservar)

- `window.DocWebCanonicalData`
- `window.DocWebSemantics`
- `window.DocWebPromptOrientator` / `window.PromptOrientator`
- `window.DocWebStorage`
- `window.DocWebApp`

### Plugin compañero opcional read-only (`docweb-glossary` / `dwg`)

- `plugins/docweb-glossary/` — manifiestos Antigravity (`plugin.json`, `mcp_config.json`), reglas, agente (`docweb-glossary-master`), skill (`docweb-glossary-companion`), logo SVG y servidor stdio MCP `dwg` cero dependencias y 100% read-only.
- `scripts/build-host-packages.cjs` & `scripts/validate-packages.cjs` — generan y validan los targets autocontenidos bajo `dist/targets/{antigravity,opencode,gemini-cli,vscode-codex}` con snapshot read-only empaquetado sin mutar los 18 JSON fuente ni contaminar el ZIP web de `npm run dist`.

---

## 3. Comandos de desarrollo

```bash
# Compilar y sincronizar paquete de datos web (idempotente, solo lectura sobre fuentes)
npm run build

# Ejecutar suite completa de pruebas E2E (12 suites modulares)
npm test

# Suite de autonomía offline (cero llamadas externas)
npm run test:autonomy

# Suite adversarial de robustez (M4-M6)
npm run test:adversarial

# Generar paquete de release web puro (ZIP, exactamente 26 archivos de producción)
npm run dist

# Construir y validar targets multi-host del plugin compañero read-only (dwg)
node scripts/build-host-packages.cjs
node scripts/validate-packages.cjs
```

---

## 4. Requisitos de verificación

- **Todas las pruebas deben pasar (100%)** antes de considerar cualquier cambio completo.
- **Cero mutación** de los **18 archivos JSON fuente** de dominio durante la compilación, empaquetado o ejecución del plugin compañero.
- **Hash SHA-256 determinista** sobre los archivos fuente originales, con ordenamiento de archivos determinista.
- **Separación** entre normalización de texto para índices de búsqueda y verificación criptográfica de integridad.
- **CSP compatible**: `script-src 'self'` sin `unsafe-inline`. No usar controladores de eventos en línea (`onclick`, `onchange`, etc.). Usar el sistema delegado `data-cmd`/`data-cmd-arg`.
- **Todo el contenido de datos insertado en el DOM** debe pasar por `escapeHtml()`.
- **file:// execution** debe seguir funcionando sin CORS ni llamadas de red.
- **Índices semánticos precomputados** son artefactos derivados, nunca fuentes de verdad competidoras.
- **Paquete de release web (`npm run dist`)** debe contener exactamente los **26 archivos** de producción requeridos (`index.html`, `app/css/app.css`, 4 módulos JS, `app/data/catalog.json`, `app/data/bundle.js` y los 18 JSON fuente), sin `.git/`, `.agents/`, `plugins/`, `dist/targets/`, `scripts/`, herramientas, tests ni reportes.

---

## 5. Restricciones (no modificar sin autorización explícita)

- No introducir Ollama, endpoints de modelos locales, LLMs remotos ni proveedores de inferencia externos.
- No introducir CDNs, servicios de fuentes remotos, bases de datos remotas o APIs externas.
- No dividir los nueve dominios en productos separados ni convertir la SPA `file://` en una MCP App iframe.
- No realizar traducciones masivas ni cambiar identificadores canónicos de términos.
- No modificar los 18 archivos JSON fuente de dominio sin una corrección autorizada y respaldada por evidencia.
- No eliminar archivos rastreados por Git sin autorización.
- No crear pruebas, canales de compilación o documentación duplicada.
- No crear nuevos documentos de continuidad si `CONTINUITY_STATE.md` ya sirve para ese propósito.

---

## 6. Estado actual (verificado)

- **769+ aserciones**, 100% aprobadas, 0 fallidas
- **12 suites**: Data Parity & Freshness, Autonomy & Preservation, Catalog & Terms, Semantic Integrity, JSON-LD & Semantic HTML5, AI Prompt Intention Orientator, Persistence & Storage Capsule, Adversarial Hardening M4–M6, DOM Security & Sanitization, Cross-Domain Search & Provenance, Browser E2E Headless (`file://`), Master E2E Verification & Hardening
- **Fase de estabilización (v1.0.0)** completa
- **Fase 2 (B-10)** completa: base semántica interdominio validada, UI de composición interdominio completada y visor de grafo semántico interactivo completado
- **B-11 Browser E2E** completado y verificado bajo `file://` con Chrome/Edge headless; PWA diferida (incompatible con `file://`)

---

## 7. Próximos pasos opcionales / mantenimiento

- Mantener sincronizado el snapshot read-only del plugin compañero `dwg` (`node scripts/build-host-packages.cjs` + `node scripts/validate-packages.cjs`) cuando cambie algún glosario autorizado.
- Evaluar un índice semántico precomputado (derivado, nunca fuente de verdad competidora) únicamente si el volumen futuro de términos justifica optimización de búsqueda interdominio.
