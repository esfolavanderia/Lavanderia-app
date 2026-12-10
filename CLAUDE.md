# Instruções para o Claude — Lavanderia EsFO

- Comunicação com o usuário sempre em **português do Brasil**, linguagem simples (o usuário não é programador).
- Repositório: `esfolavanderia/esfolavanderia.github.io` (site em https://esfolavanderia.github.io/).
- Fluxo de trabalho: o usuário pede alterações pelo chat; o Claude altera o código e faz commit/push direto na `main`.
  O GitHub Actions (`.github/workflows/pages.yml`) publica a pasta `public/` no GitHub Pages em ~1–2 min.
- Não há etapa de build nem npm: HTML/CSS/JS puro com módulos ES; Firebase JS SDK importado do CDN gstatic (v10.12.2).
- Firebase: projeto `esfo-lavanderia`. Só Authentication (e-mail/senha) e Firestore. Sem Hosting, sem Functions (plano Spark).
- **Regras do Firestore** ficam em `firestore.rules` e NÃO são publicadas pelo GitHub. O usuário escolheu que o Claude
  as publique pelo **navegador embutido do app Claude** no computador dele (já logado em esfolavanderia@gmail.com,
  conta `/u/2/` no console): abrir https://console.firebase.google.com/u/2/project/esfo-lavanderia/firestore/databases/-default-/security/rules,
  substituir o texto do editor (CodeMirror 6: `document.querySelector('.cm-content').cmView.view.dispatch(...)`,
  com o texto obtido por `fetch` em raw.githubusercontent.com/<repo>/<SHA do commit>/firestore.rules, conferindo o hash SHA-256),
  conferir que ficou igual ao arquivo e clicar em **Publicar**. Se o navegador/computador não estiver disponível,
  passe ao usuário o passo a passo para colar manualmente.
- Cadastro só com e-mail `@pm.pr.gov.br` (constante `DOMINIO_EMAIL`) e confirmado pelo link enviado; o documento em `users`
  (pedido de acesso pendente) só é criado após a confirmação. As regras exigem e-mail institucional verificado.
- O administrador principal é `esfolavanderia@gmail.com` (constante em `public/js/config.js` e em `firestore.rules`).
- Regras de negócio têm como BASE as "Normas de Utilização da Lavanderia" (V10), arquivo do Projeto. As normas NÃO são fixas:
  podem mudar, e os pedidos do usuário prevalecem sobre o PDF quando divergirem (implemente o que ele pedir; só avise
  em uma linha se contrariar a norma vigente). Mantenha os valores configuráveis em `public/js/config.js`.
  Cite o artigo nas mensagens do app apenas quando a regra ainda corresponder à norma.
- Identidade visual: cores do brasão da EsFO (azul-marinho `#0d274d` e dourado `#c9a227`) — manter esse padrão.
- Modelo de dados (Firestore):
  - `users/{uid}`: nome ("Cadete " + nome de guerra), nomeGuerra, email, papel (`usuario` | `missao` | `admin`), status (`pendente` | `aprovado` | `recusado` | `bloqueado`; sem campo = aprovado), criadoEm
  - `equipamentos/{id}`: nome, tipo (`lavar` | `secar` | `tanquinho` | `mueller`), ordem, status (`livre` | `ocupado` | `manutencao`), uso{...}
  - `usos/{dia_cota_uid}`: um documento por uso; o ID determinístico garante a cota diária
  - `caixas/{cxNN}`: numero, estado (`vazia` | `seca` | `molhada`), dono{uid,nome}, registradoEm
  - `ocorrencias/{auto}`: defeitos informados
  - `historico/{auto}`: log de ações (leitura só da missão/admin)
- Antes de commitar, rode `node --input-type=module --check < arquivo.js` nos JS alterados.

- Ideias guardadas para depois ficam em `IDEIAS.md` (marque [x] quando implementar).
