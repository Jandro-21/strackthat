# Política de seguridad

## Reportar una vulnerabilidad

Si encuentras una vulnerabilidad de seguridad, repórtala de forma privada al
propietario del repositorio en lugar de abrir un issue público:

- **Jandro-21** — contacto: https://github.com/Jandro-21; reportes sensibles vía GitHub Private Vulnerability Reporting si está habilitado.

Incluye una descripción del problema, pasos para reproducirlo y el impacto
estimado. Responderemos lo antes posible y coordinaremos la Divulgación
Responsable antes de cualquier publicación.

## Modelo de autenticación

- **Cuenta única por usuario**: la cuenta se crea y se actualiza solo a partir
  de un **idToken de Google verificado** (validado contra el endpoint `tokeninfo`
  de Google y contrastado con el `GOOGLE_CLIENT_ID` configurado). No existe
  registro con contraseña.
- **Tokens de sesión firmados con HMAC-SHA256** usando `SESSION_SECRET`, con
  **expiración de 30 días**.
- **Las escrituras exigen token Bearer**: cualquier operación que modify estado
  (me gusta, swipes, historial, playlists, vinculación de cookie de YouTube
  Music, selección de cuenta) requiere la cabecera
  `Authorization: Bearer <sessionToken>`; sin token válido la API responde `401`.

## Variables de entorno requeridas

### Worker (`worker/`, Cloudflare Workers)

| Variable | Obligatoria | Notas |
| --- | --- | --- |
| `SESSION_SECRET` | Sí | Secreto HMAC para los tokens de sesión. Configurar con `wrangler secret put SESSION_SECRET`. No debe versionarse ni quedar vacío. |
| `GOOGLE_CLIENT_ID` | Sí | Cliente OAuth de Google usado para verificar el `aud` del idToken; sin él se rechaza la autenticación. |
| `ALLOWED_ORIGINS` | Recomendada | Orígenes permitidos por CORS (lista separada por comas). |

### Backend Ktor (`backend/`)

| Variable | Obligatoria | Notas |
| --- | --- | --- |
| `SESSION_SECRET` | Sí | El arranque falla si no está definida. |
| `GOOGLE_CLIENT_ID` | Sí | Cliente OAuth de Google para verificar el idToken; sin él se rechaza la autenticación. |
| `ALLOWED_ORIGINS` | Recomendada | Orígenes permitidos por CORS. |

### Móvil (`mobile/`, Expo)

| Variable | Notas |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | URL del backend/worker (p. ej. la URL de despliegue del Worker). |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Cliente OAuth web de Google. |
| `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` | Cliente OAuth Android de Google. |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | Cliente OAuth iOS de Google. |

> Las variables `EXPO_PUBLIC_*` se incrustan en el bundle del cliente: nunca
> deben contener secretos, solo identificadores públicos.

## Rotación de `SESSION_SECRET`

Rotar el secreto **invalida todas las sesiones activas**: los tokens firmados
con el secreto anterior dejan de verificar y los usuarios deberán volver a
iniciar sesión.

1. Genera un secreto nuevo y largo (mínimo 32 caracteres aleatorios):
   `openssl rand -base64 32`
2. Worker: `wrangler secret put SESSION_SECRET` (y redespliega si es necesario).
3. Backend Ktor: actualiza la variable de entorno `SESSION_SECRET` y reinicia
   el proceso.
4. Comprueba que el login con Google funciona y que las peticiones con tokens
   antiguos reciben `401`.

Rótalo si sospechas exposición del secreto, si cambia el personal con acceso a
los despliegues, o de forma periódica (p. ej. trimestral).

## Comprobaciones de seguridad en CI

El job `security` de `.github/workflows/ci.yml` ejecuta en cada push y PR a
`main`:

- `npm audit --audit-level=high` en `worker/` y `mobile/` (falla con
  vulnerabilidades high o superiores).
- `pip-audit` sobre las dependencias de `scripts/spotify-export`.
- `gitleaks` escaneando el historial completo del repositorio en busca de
  secretos filtrados.