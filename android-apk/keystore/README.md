# Keystore de assinatura do MYBALANCE

Este keystore assina o APK de instalação direta (`com.mybalance.app`).

- Arquivo: `mybalance-release.jks`
- Alias: `mybalance`
- As senhas ficam em `keystore.properties` para o Gradle assinar o release.

Guarde estes arquivos. Uma atualização do app no celular só instala por cima se for assinada com o **mesmo** keystore.
