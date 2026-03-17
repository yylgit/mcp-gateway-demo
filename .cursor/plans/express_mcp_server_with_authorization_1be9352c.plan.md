---
name: Express MCP Server with Authorization
overview: 在现有 package.json 基础上初始化 Express 项目，实现符合 MCP Authorization 规范的 MCP Server（资源服务器）及内置最小 OAuth 2.1 授权服务，支持发现、401/403 响应、Bearer 校验与 PKCE 授权码流程。
todos: []
isProject: false
---

# Express MCP Server 与完整 Authorization 实现计划

## 目标与规范依据

- **MCP Server**：作为 OAuth 2.1 资源服务器，实现 [RFC9728](https://datatracker.ietf.org/doc/html/rfc9728) Protected Resource Metadata、401/403 与 Bearer Token 校验（[MCP Authorization - Authorization Server Location](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization#authorization-server-location)）。
- **内置 Authorization Server**：最小 OAuth 2.1 实现（授权码 + PKCE、发现、Token 端点），用于本地端到端联调；MCP Server 通过配置（issuer、JWKS）校验其签发的 JWT。

## 架构概览

```mermaid
sequenceDiagram
    participant C as MCP_Client
    participant MCP as Express_MCP_Server
    participant AS as Builtin_Auth_Server

    C->>MCP: MCP request no token
    MCP-->>C: 401 WWW-Authenticate resource_metadata scope
    C->>MCP: GET .well-known/oauth-protected-resource
    MCP-->>C: resource authorization_servers scopes_supported
    C->>AS: GET .well-known/oauth-authorization-server
    AS-->>C: issuer token_endpoint authorization_endpoint code_challenge_methods_supported
    C->>AS: Auth request + PKCE + resource
    AS-->>C: Redirect with code
    C->>AS: Token request code_verifier resource
    AS-->>C: JWT access_token aud=resource
    C->>MCP: MCP request Authorization Bearer token
    MCP->>MCP: Validate JWT aud scope
    MCP-->>C: MCP response
```



## 一、项目初始化与依赖

- **根目录**：沿用现有 [package.json](package.json)，增加脚本与依赖。
- **依赖**：
  - `express`：HTTP 服务
  - `@modelcontextprotocol/sdk`、`zod`：MCP 协议与 Streamable HTTP 服务端
  - `jsonwebtoken`、`jwks-rsa`：JWT 校验（RS256/HS256 可选，demo 可用 HS256）
  - `cors`、`dotenv`、`uuid`：CORS、环境变量、state/code_verifier 等
- **脚本**：`start`（node 运行入口）、`dev`（nodemon）。
- **入口**：`src/index.js` 或 `src/index.ts`（若采用 TypeScript 再增加 ts-node/tsconfig）。

技术选型建议：先用 **JavaScript (CommonJS)** 与 `src/index.js` 保持与现有 `"type": "commonjs"` 一致，后续可再迁 TypeScript。

## 二、目录结构

```
src/
  index.js              # Express 入口，挂载路由与 MCP
  config.js             # 从 process.env 读取 MCP_RESOURCE_URI, AUTH_ISSUER, PORT, JWT_SECRET 等
  mcp/
    transport.js        # 创建 NodeStreamableHTTPServerTransport，挂到 /mcp
    server.js           # 使用 SDK 的 Server 注册 tools/resources，与 transport 连接
  auth/
    middleware.js       # Bearer 解析、JWT 校验（audience=resource）、scope 校验；失败 401/403 + WWW-Authenticate
  discovery/
    protected-resource.js  # GET /.well-known/oauth-protected-resource 返回 RFC9728 元数据
  oauth/
    discovery.js        # GET /.well-known/oauth-authorization-server（及可选 openid-configuration）
    authorize.js        # GET /oauth/authorize（登录/同意页、redirect_uri + code + state）
    token.js            # POST /oauth/token（code + code_verifier + client_id + redirect_uri + resource）
    store.js            # 内存存储 pending codes（code_verifier, client_id, resource, scope, sub）
```

## 三、MCP Server（资源服务器）实现要点

1. **路由与 Transport**
  - 单一路径 `/mcp`，同时支持 **POST**（JSON-RPC 请求体）和 **GET**（SSE）。使用 `@modelcontextprotocol/sdk` 的 `NodeStreamableHTTPServerTransport`，在 Express 中：
    - `app.post('/mcp', ...)` 与 `app.get('/mcp', ...)` 将 `req`/`res` 交给 `transport.handleRequest`（具体 API 以 SDK 文档为准，例如传入 `req, res, req.body`）。
  - 所有到达 `/mcp` 的请求先经 **auth middleware**，再进入 transport。
2. **Protected Resource Metadata（RFC9728）**
  - 在 [discovery/protected-resource.js](src/discovery/protected-resource.js) 中实现：
    - `GET /.well-known/oauth-protected-resource` 返回 JSON：
      - `resource`：MCP 服务 canonical URI（来自配置，如 `http://localhost:3000` 或 `https://mcp.example.com`，无尾随斜杠）
      - `authorization_servers`：至少一项，指向内置 AS 的 issuer（例如 `http://localhost:3000` 或单独端口）
      - `scopes_supported`：如 `["mcp:read", "mcp:write"]`，与 401/403 的 `scope` 一致
  - 可选：支持 path 变体 `/.well-known/oauth-protected-resource/mcp`（与 MCP 路径一致），便于客户端按路径探测。
3. **401 Unauthorized**
  - 当请求未带 `Authorization: Bearer ...` 或 token 无效/过期时，auth middleware 返回 **401**，并设置：
    - `WWW-Authenticate: Bearer resource_metadata="<本机 Protected Resource Metadata 的完整 URL>", scope="mcp:read"`（或 `scopes_supported` 的合理默认）。
  - 不调用 MCP transport，直接 `res.status(401).end()` 或 `res.json()`。
4. **403 Forbidden（insufficient_scope）**
  - 若已校验通过 JWT，但当前请求所需 scope 不在 token 的 `scope` 内，返回 **403**，并设置：
    - `WWW-Authenticate: Bearer error="insufficient_scope", scope="mcp:read mcp:write", resource_metadata="..."[, error_description="..."]`。
  - 规范允许在 `scope` 中同时包含已有与新增 scope，便于 client 做 step-up。
5. **Token 校验（OAuth 2.1 Section 5.2 + RFC 8707）**
  - 从 `Authorization` 头解析 Bearer token；
  - 使用 `jsonwebtoken` + `jwks-rsa`（或 HS256 用 JWT_SECRET）校验签名与过期；
  - **Audience**：必须包含当前 MCP 的 `resource` URI（或与配置的 resource 一致），否则视为无效，返回 401；
  - 将解析后的 payload（如 `sub`, `scope`）挂到 `req.auth` 供后续 MCP 或业务使用。

## 四、内置 Authorization Server 实现要点

1. **发现**
  - `GET /.well-known/oauth-authorization-server` 返回 RFC8414 风格元数据：
    - `issuer`、`authorization_endpoint`、`token_endpoint`、`jwks_uri`（若用 RS256）、`scopes_supported`、`code_challenge_methods_supported: ["S256"]`、`client_id_metadata_document_supported: true`（可选）。
  - 可选：`GET /.well-known/openid-configuration` 返回兼容 OpenID Connect Discovery 的文档，并包含 `code_challenge_methods_supported`，以便 MCP 客户端按规范探测。
2. **授权端点 GET /oauth/authorize**
  - 查询参数：`response_type=code`, `client_id`, `redirect_uri`, `scope`, `state`, `code_challenge`, `code_challenge_method=S256`, `resource`（RFC 8707）；
  - 校验 `redirect_uri` 与 client 注册一致（demo 可写死若干 localhost redirect_uris 或从 Client ID Metadata Document 拉取）；
  - 简单登录/同意页（可内存 session 或 cookie 标识已登录用户），同意后生成 `code`（随机、短期有效），将 `code_verifier` 的 hash 与 `code` 关联存入 store，然后 `302 redirect_uri?code=...&state=...`。
3. **Token 端点 POST /oauth/token**
  - 参数：`grant_type=authorization_code`, `code`, `redirect_uri`, `client_id`, `code_verifier`, `resource`；
  - 校验 `code`、`code_verifier`（S256 与存储的 challenge 一致）、`redirect_uri`、`client_id`、`resource`；
  - 签发 JWT：`aud` = 请求中的 `resource`（即 MCP 的 canonical URI），`iss` = AS 的 issuer，`sub`、`scope`、`exp`（短期），签名用 HS256（demo）或 RS256 + jwks_uri。
4. **Client 注册方式（Demo）**
  - 优先支持 **Client ID Metadata Documents**：若 `client_id` 为 HTTPS URL，则 GET 该 URL，校验返回 JSON 的 `client_id` 与 URL 一致、`redirect_uri` 在列表中；
  - 可选：预注册若干 `client_id`（如 `https://localhost/callback` 对应的 metadata URL 或固定 client_id）便于 Cursor 等客户端测试。

## 五、配置与环境变量


| 变量                 | 说明                                                   | 示例                      |
| ------------------ | ---------------------------------------------------- | ----------------------- |
| `PORT`             | HTTP 端口                                              | `3000`                  |
| `MCP_RESOURCE_URI` | MCP 资源 canonical URI（用于 aud 校验与 metadata 的 resource） | `http://localhost:3000` |
| `AUTH_ISSUER`      | 授权服务器 issuer（与 MCP 同源时可与 MCP_RESOURCE_URI 相同）        | `http://localhost:3000` |
| `JWT_SECRET`       | HS256 密钥（demo）；生产建议 RS256 + JWKS                     | 随机长字符串                  |


`.env.example` 提供上述示例，README 中说明如何配置并启动 MCP + AS。

## 六、安全与合规注意点

- **Origin 校验**：Streamable HTTP 规范建议校验 `Origin` 防 DNS rebinding，可在 `/mcp` 上对非白名单 Origin 返回 403。
- **HTTPS**：生产环境必须 HTTPS；本地 demo 可用 HTTP，在 README 中注明。
- **Token**：仅接受为当前 `resource`（MCP 自身）签发的 token，不做 token 透传。
- **PKCE**：AS 仅接受 `code_challenge_method=S256`，且校验 `code_verifier`。

## 七、交付与验证

- 提供 `README.md`：项目说明、环境变量、启动方式、如何用 MCP 客户端（如 Cursor）配置 `resource` 与授权端点进行联调。
- 可选：`scripts/` 下简单脚本，用 curl 依次请求：未认证 MCP → 401；GET Protected Resource Metadata；GET AS 发现；授权码流程（浏览器 + curl 换 token）；带 Bearer 的 MCP 请求 → 200。

---

实现时按顺序：**配置与目录 → discovery（Protected Resource + AS 发现）→ auth middleware（401/403 + JWT）→ MCP transport 与 server 挂载 → OAuth 授权与 Token 端点 → 联调与文档**。