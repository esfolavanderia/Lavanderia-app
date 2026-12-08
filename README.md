# Lavanderia EsFO

Sistema de controle de utilização da lavanderia da Escola de Formação de Oficiais (EsFO),
conforme as *Normas de Utilização da Lavanderia* (V10, nov/2026).

- **Site:** https://esfolavanderia.github.io/Lavanderia-app/
- **Banco e login:** Firebase (projeto `esfo-lavanderia`): Authentication (e-mail/senha) + Cloud Firestore
- **Hospedagem:** GitHub Pages, publicado automaticamente a cada alteração na branch `main`

## Funcionalidades
- Login individual (e-mail e senha), cadastro e recuperação de senha
- Painel em tempo real das máquinas de lavar (M1–M5), secadoras (S1–S6), tanquinho e secadora Mueller
- Registro de uso com início e fim, cota de 1 uso por dia de cada tipo (Art. 4º)
- Tempos máximos por tipo de carga e extensão única da secagem com justificativa (Art. 7º, 8º, 11)
- Fila da secadora (caixas de roupas molhadas) com prioridade (Art. 13)
- Caixas de roupas secas com alerta de prazo de 12h (Art. 14)
- Informar defeito e sinalizar equipamento em manutenção (Art. 18 e 19)
- Área de gestão (missão/admin): ocorrências, usos do dia, histórico, usuários e configuração

## Estrutura
```
public/              site publicado (HTML/CSS/JS puro, sem etapa de build)
  index.html
  css/style.css
  js/firebase.js     configuração do Firebase
  js/config.js       regras de negócio (cotas, tempos, equipamentos)
  js/app.js          aplicação
firestore.rules      regras de segurança do banco (colar no console do Firebase)
.github/workflows/   publicação automática no GitHub Pages
```
