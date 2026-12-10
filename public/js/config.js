// Regras de negócio baseadas nas "Normas de Utilização da Lavanderia" (V10, nov/2026).

// E-mail com acesso total de administrador (não pode ser rebaixado pelo app).
export const SUPER_ADMIN_EMAIL = "esfolavanderia@gmail.com";

// Só e-mails deste domínio podem pedir acesso (exceto o administrador principal).
export const DOMINIO_EMAIL = "pm.pr.gov.br";

// Prefixo colocado automaticamente antes do nome de guerra no cadastro.
export const PREFIXO_NOME = "Cadete";

export const PAPEIS = {
  usuario: "Usuário",
  missao: "Integrante da missão",
  admin: "Administrador",
};

// Cada "cota" é 1 utilização por dia por usuário (Art. 4º e § 1º).
export const COTAS = {
  lavar: "Máquina de lavar",
  secar: "Secadora",
  tanquinho: "Tanquinho",
  mueller: "Secadora Mueller",
};

export const TIPOS = {
  lavar: { nome: "Máquina de lavar", cota: "lavar" },
  secar: { nome: "Secadora", cota: "secar" },
  tanquinho: { nome: "Tanquinho", cota: "tanquinho" },
  mueller: { nome: "Secadora Mueller", cota: "mueller" },
};

// Equipamentos criados na inicialização (Art. 3º, III).
export const EQUIPAMENTOS_INICIAIS = [
  ...[1, 2, 3, 4, 5].map((n, i) => ({ id: `M${n}`, nome: `M${n}`, tipo: "lavar", ordem: i })),
  ...[1, 2, 3, 4, 5, 6].map((n, i) => ({ id: `S${n}`, nome: `S${n}`, tipo: "secar", ordem: 10 + i })),
  { id: "TANQ", nome: "Tanquinho", tipo: "tanquinho", ordem: 20 },
  { id: "MUEL", nome: "Mueller", tipo: "mueller", ordem: 21 },
];

export const NUM_CAIXAS_PADRAO = 20;

// Opções de carga e tempo máximo (Art. 7º, 8º e 11).
export const CARGAS = {
  lavar: [{ id: "lavagem", nome: "Lavagem", padrao: 60, max: 180, extra: 0 }],
  tanquinho: [{ id: "lavagem", nome: "Lavagem", padrao: 40, max: 180, extra: 0 }],
  secar: [
    { id: "leve", nome: "Roupas leves (íntimas, TFM, camisetas)", padrao: 50, max: 50, extra: 30 },
    { id: "pesada", nome: "Roupas pesadas (fardamento, jeans)", padrao: 180, max: 180, extra: 30 },
    { id: "cobertor", nome: "Cobertores", padrao: 180, max: 180, extra: 50 },
  ],
  mueller: [
    { id: "leve", nome: "Roupas leves (íntimas, TFM, camisetas)", padrao: 50, max: 50, extra: 30 },
    { id: "pesada", nome: "Roupas pesadas (fardamento, jeans)", padrao: 180, max: 180, extra: 30 },
    { id: "cobertor", nome: "Cobertores", padrao: 180, max: 180, extra: 50 },
    { id: "tenis", nome: "Tênis / coturnos (até 4 pares)", padrao: 90, max: 90, extra: 30 },
  ],
};

// Prazo para retirar roupas secas da caixa (Art. 14).
export const PRAZO_CAIXA_SECA_HORAS = 12;
// Tolerância da fila da secadora (Art. 13, § 3º).
export const TOLERANCIA_FILA_MIN = 10;

export const ITENS_PROIBIDOS = [
  "Calçados (exceto tênis/coturnos na Mueller)",
  "Saco cairê (velame), mochilas e similares",
  "Materiais plásticos",
  "Panos de chão",
  "Objetos que possam danificar os equipamentos",
];
