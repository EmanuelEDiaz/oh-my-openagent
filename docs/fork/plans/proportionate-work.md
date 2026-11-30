# H59 — Trabajo proporcionado: planificar y ejecutar según el tamaño real de la tarea (30-11-2026)

## Qué pasó (uso real, 29-11-2026)
El usuario pidió a Prometheus, en su carpeta de libros (852 PDFs): "organízalos en carpetas por tipo, libros del mismo
tomo…" y que los duplicados se borren solo si su contenido es idéntico. Resultado tras 70 minutos: ningún libro movido.
- Prometheus: 36 min, 74 mensajes, exploración en segundo plano, auditoría con Metis, una compactación; plan de 9
  pasos + 4 verificaciones finales ("Large").
- Atlas (`/ulw-execute`): 30 min, 2 de 13 pasos (inventario con hashes, lista de duplicados); cada paso por un
  subagente y verificado por otro (~5 min por verificación).
- El usuario: "¿por qué no solo organizas en carpetas y ya?" → Atlas justificó el método y siguió igual. Al final
  abortó una verificación: "es una tarea simple".
- Tras un corte de red, el subagente del paso 2 acabó con "unknown certificate verification error" y el plugin lo
  envolvió en "SUBAGENT WORK COMPLETED" y "TASK ALREADY COMPLETE - ADVANCE TO NEXT" (el paso no estaba verificado).
Nada se borró (852 archivos). El usuario decidió dejar sus libros para repetirlos con OpenCode tras el arreglo.

## Causas
1. `ulw-plan` (Phase 0 Classify) dimensiona por archivos/código: "Trivial = un archivo, obvio"; una operación
   mecánica sobre muchos archivos sale "Large" y recibe el flujo completo.
2. `ulw-execute` obliga a un verificador independiente para cada paso ("a worker done claim is never final"), aunque
   el paso se compruebe con un comando.
3. Nada hace que el agente cambie al camino corto cuando el usuario pide simplificar.
4. Hook de Atlas (`tool-execute-after-subagent-completion.ts`, `subagent-completion-reminder.ts`): (D1) un resultado de
   subagente que es un error se presenta como trabajo terminado; (D2) el paso se apunta como verificado
   (`verifiedTaskKeys`) al pedir la verificación, no al hacerla, y el paso en curso puede resolverse mal, lo que da
   "TASK ALREADY COMPLETE".

## Decisión del usuario (30-11-2026): las cuatro partes
1. Nivel **"recado"** en `ulw-plan`: operación mecánica con reglas claras (ordenar, renombrar, deduplicar…) → plan de
   1-3 pasos, sin Metis ni Momus, una confirmación del usuario. El tamaño se juzga por riesgo y complejidad, no por el
   número de archivos.
2. **Verificación proporcional** en `ulw-execute`: un paso comprobable con un comando lo comprueba el jefe leyendo la
   evidencia; el verificador independiente queda para cambios de código y pasos destructivos (p. ej. borrar).
3. **Hacer caso a "hazlo simple"**: si el usuario pide simplificar, el agente cambia al camino corto y lo confirma, en
   vez de justificar el largo.
4. **D1 y D2**: un error del subagente se presenta como error (sin "completed" ni "advance"); "verificado" solo tras
   verificar; el paso en curso se resuelve del propio encargo.

## Verificación
- D1/D2: pruebas en rojo primero (hook de Atlas) con el resultado exacto del incidente.
- Skills (prosa): sin pruebas de contrato de texto (prohibidas); se miden en el banco. Copia de Codex regenerada con
  `sync-skills.mjs` y sus pruebas de deriva en verde.
- Banco: caso nuevo "recado" (fixture con una carpeta de archivos, series y duplicados exactos y casi exactos): tiempo,
  peticiones al modelo y corrección (nada perdido, solo duplicados exactos borrados), antes/después. En el ASUS.
- QA real: la misma petición en la TUI sobre el fixture.
