# MYBALANCE — Especificação de Segurança Firestore (Phase 0 TDD)

## 1. Invariantes de Dados (Master Source of Truth)
1. **Propriedade Absoluta (`/users/{userId}`)**: Nenhum usuário pode ler, listar, criar, alterar ou excluir documentos fora do seu próprio `request.auth.uid`.
2. **Master Gate Relacional**: Toda subcoleção sob `/users/{userId}/...` exige que o documento pai `/users/{userId}` exista (`exists(...)`) e pertença ao `request.auth.uid` (e `email_verified == true` em toda escrita).
3. **Isolamento de PII**: `email` e `displayName` residem exclusivamente em `/users/{userId}/private/profile`, acessíveis apenas pelo próprio dono (`isOwner(userId)`).
4. **Zero Credenciais Bancárias / Segredos**: Nenhuma coleção aceita senhas bancárias, PINs, `clientSecret`, `accessToken` ou chaves extras (chaves estritas via `hasAll` + `hasOnly`).
5. **Integridade Referencial**: `transactions` e `savingsGoals` só podem ser criados referenciando um `accountId` existente dentro de `/users/{userId}/accounts/{accountId}`.
6. **Imutabilidade e Tempo Estrito**: `ownerId`, `id`, `itemId` e `createdAt` são imutáveis após criação; `createdAt == request.time` na criação e `updatedAt == request.time` na atualização.
7. **Estado Terminal em Conexões**: Uma conexão Open Finance com `status == 'revoked'` não pode retornar para `active` via atualização (bloqueio de estado terminal).

## 2. "Dirty Dozen" — 12 Payloads Maliciosos (Todos devem retornar PERMISSION_DENIED)
1. **Identity Spoofing (Create Account)**: Usuário A tenta criar `/users/userB/accounts/acc_1` com `ownerId: "userB"`.
2. **Cross-Owner Spoof Inside Own Path**: Usuário A tenta criar `/users/userA/accounts/acc_1` com `ownerId: "userB"`.
3. **Shadow Field / Secret Injection**: Usuário A envia `{ ..., bankPassword: "1234", accessToken: "xyz" }` na criação de conta ou conexão.
4. **Unverified Email Write**: Usuário A com `email_verified: false` tenta criar `/users/userA`.
5. **ID Poisoning**: Usuário A tenta criar `/users/userA/accounts/` com `accountId` contendo caracteres inválidos (`../evil`) ou > 128 chars.
6. **Orphan Transaction**: Usuário A tenta criar uma transação com `accountId: "acc_inexistente"`.
7. **Timestamp Forgery**: Usuário A envia `createdAt` falsificado (diferente de `request.time`).
8. **Negative/Invalid Transaction Amount**: Usuário A tenta criar transação com `amount: -500` ou `amount: "100"`.
9. **String Size Exhaustion (Denial of Wallet)**: Usuário A envia `nickname` com 500 caracteres (limite máximo: 60).
10. **Immutable Field Tampering**: Usuário A tenta alterar `ownerId` ou `createdAt` via `updateDoc`.
11. **Terminal State Resurrection**: Usuário A tenta alterar `openFinanceConnections/{id}` de `status: "revoked"` de volta para `status: "active"`.
12. **Blanket List / Cross-User PII Read**: Usuário A tenta fazer `get` ou `list` em `/users/userB/private/profile` ou `/users/userB/accounts`.
