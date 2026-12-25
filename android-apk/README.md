# MYBALANCE Android APK

Wrapper Android isolado do app web MYBALANCE. Esta pasta **não altera** o projeto web (`src/`, `server.ts`, Firebase, Vite). O APK abre o deploy ao vivo:

`https://mybalance-2.ai.studio/`

## Identidade

- Nome: **MYBALANCE**
- Pacote: `com.mybalance.app`
- minSdk: 26 (Android 8.0)
- targetSdk: 35

## O que o WebView faz

- User-Agent de Chrome Mobile, sem o marcador `; wv)`, para o login Google/Firebase não cair em `403 disallowed_useragent`
- `signInWithPopup` com janelas múltiplas (`onCreateWindow` / `onCloseWindow`)
- Cookies e cookies de terceiros, JavaScript, `localStorage` / IndexedDB
- Deep links `intent://` e esquemas de apps bancários do Open Finance / Pluggy
- Exportar CSV (downloads `blob:`) salvos em **Downloads**
- Botão Voltar navega o histórico do WebView
- Tela offline em português com **Tentar novamente**
- Barras de status/navegação escuras no fundo `#0A0D0C`

## Gerar o APK

Requisitos: OpenJDK 17, Android SDK 35, Gradle Wrapper.

```bash
cd android-apk
./scripts/build-release.sh
```

O APK assinado sai em `app/build/outputs/apk/release/app-release.apk`.

## Instalar no celular

1. Copie `MYBALANCE.apk` para o Android.
2. Permita instalar apps de fontes desconhecidas para o gerenciador de arquivos.
3. Abra o APK e instale.
4. Entre com a mesma conta Google usada no site.
5. Para Open Finance, autorize o banco e, se o Android pedir, abra o app da instituição.

Atualizações precisam ser assinadas com o mesmo keystore em `keystore/`.
