import type {
  PlannerChecklistItem,
  PlannerPracticeMode,
  PlannerPriority,
  PlannerReference,
  PlannerVideo,
} from './types';

export interface BlueprintPlanMeta {
  title: string;
  goalSummary: string;
  startDate: string;
  targetDate: string;
  dailyMinutes: number;
}

export interface BlueprintItemSeed {
  dayNumber: number;
  weekNumber: number;
  scheduledDate: string;
  unitLabel: string;
  title: string;
  objective: string;
  priority: PlannerPriority;
  estimatedMinutes: number;
  topicId: string | null;
  practiceMode: PlannerPracticeMode;
  targetQuestions: number;
  targetSecondsPerQ: number;
  explanationMd: string;
  pdfUrl: string | null;
  videos: PlannerVideo[];
  references: PlannerReference[];
  checklist: PlannerChecklistItem[];
}

export function addDaysIso(startIso: string, daysToAdd: number): string {
  const [y, m, d] = startIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + daysToAdd);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

const OFFICIAL_REFS = {
  syllabusPt: {
    label: 'IREB CPRE-FL Syllabus (PT-BR)',
    url: 'https://cpre.ireb.org/en/downloads-and-resources/downloads?lang=pt#cpre-foundation-level-syllabus',
    sourceType: 'official' as const,
  },
  handbookPt: {
    label: 'IREB CPRE-FL Handbook (PT-BR)',
    url: 'https://cpre.ireb.org/en/downloads-and-resources/downloads?lang=pt#cpre-foundation-level-handbook',
    sourceType: 'official' as const,
  },
  glossaryPt: {
    label: 'IREB CPRE Glossary (PT-BR)',
    url: 'https://cpre.ireb.org/en/downloads-and-resources/downloads?lang=pt#cpre-glossary',
    sourceType: 'official' as const,
  },
  factsheetPt: {
    label: 'IREB CPRE-FL Fact Sheet (PT-BR)',
    url: 'https://cpre.ireb.org/en/downloads-and-resources/downloads?lang=pt#cpre-foundation-level-fact-sheet',
    sourceType: 'official' as const,
  },
  examRegEn: {
    label: 'IREB Examination Regulations (EN)',
    url: 'https://cpre.ireb.org/en/downloads-and-resources/downloads?lang=en#cpre-foundation-level-and-agile-primer-examination-regulations',
    sourceType: 'official' as const,
  },
  reAgilePt: {
    label: 'IREB RE@Agile Handbook (PT-BR)',
    url: 'https://cpre.ireb.org/en/downloads-and-resources/downloads?lang=pt#cpre-re-agile-handbook',
    sourceType: 'official' as const,
  },
  elicitationPt: {
    label: 'IREB Requirements Elicitation Handbook (PT-BR)',
    url: 'https://cpre.ireb.org/en/downloads-and-resources/downloads?lang=pt#cpre-requirements-elicitation-handbook',
    sourceType: 'official' as const,
  },
  managementPt: {
    label: 'IREB Requirements Management Handbook (PT-BR)',
    url: 'https://cpre.ireb.org/en/downloads-and-resources/downloads?lang=pt#cpre-requirements-management-handbook',
    sourceType: 'official' as const,
  },
  modelingEn: {
    label: 'IREB Requirements Modeling Handbook (EN)',
    url: 'https://cpre.ireb.org/en/downloads-and-resources/downloads?lang=en#cpre-requirements-modeling-handbook',
    sourceType: 'official' as const,
  },
  principlesPoster: {
    label: 'The Nine Fundamental Principles of RE (IREB)',
    url: 'https://cpre.ireb.org/en/downloads-and-resources/downloads?lang=en#the-nine-fundamental-principles-of-requirements-engineering',
    sourceType: 'official' as const,
  },
  cockpit: {
    label: 'IREB Cockpit — Webinars e Autoavaliação',
    url: 'https://ireb.org/en/community/ireb-cockpit',
    sourceType: 'official' as const,
  },
  etceL01: {
    label: 'ETCE-Lab — RE-L01 Introduction (PDF)',
    url: 'https://github.com/ETCE-LAB/teaching-material/blob/c333f1a00975abb44c4d44229aaa96dff878492f/Requirements-Engineering/RE-L01-Introduction.pdf',
    sourceType: 'academic' as const,
  },
  etceL02: {
    label: 'ETCE-Lab — RE-L02 System Context & Boundaries (PDF)',
    url: 'https://github.com/ETCE-LAB/teaching-material/blob/c333f1a00975abb44c4d44229aaa96dff878492f/Requirements-Engineering/RE-L02-System-Context-Boundaries-and-Types-of-Requirements.pdf',
    sourceType: 'academic' as const,
  },
  etceL03: {
    label: 'ETCE-Lab — RE-L03 Elicitation Part 1 (PDF)',
    url: 'https://github.com/ETCE-LAB/teaching-material/blob/c333f1a00975abb44c4d44229aaa96dff878492f/Requirements-Engineering/RE-L03-Elicitation--Part-1.pdf',
    sourceType: 'academic' as const,
  },
  etceL04: {
    label: 'ETCE-Lab — RE-L04 Elicitation Part 2 (PDF)',
    url: 'https://github.com/ETCE-LAB/teaching-material/blob/c333f1a00975abb44c4d44229aaa96dff878492f/Requirements-Engineering/RE-L04-Elicitation--Part-2.pdf',
    sourceType: 'academic' as const,
  },
  etceL05: {
    label: 'ETCE-Lab — RE-L05 Negotiation (PDF)',
    url: 'https://github.com/ETCE-LAB/teaching-material/blob/c333f1a00975abb44c4d44229aaa96dff878492f/Requirements-Engineering/RE-L05-Negotiation.pdf',
    sourceType: 'academic' as const,
  },
  etceL06: {
    label: 'ETCE-Lab — RE-L06 Documentation Intro (PDF)',
    url: 'https://github.com/ETCE-LAB/teaching-material/blob/c333f1a00975abb44c4d44229aaa96dff878492f/Requirements-Engineering/RE-L06-Documentation--Introduction.pdf',
    sourceType: 'academic' as const,
  },
  etceL07: {
    label: 'ETCE-Lab — RE-L07 Documentation Textual (PDF)',
    url: 'https://github.com/ETCE-LAB/teaching-material/blob/c333f1a00975abb44c4d44229aaa96dff878492f/Requirements-Engineering/RE-L07-Documentation--Textual.pdf',
    sourceType: 'academic' as const,
  },
  etceL08: {
    label: 'ETCE-Lab — RE-L08 Model-based Documentation (PDF)',
    url: 'https://github.com/ETCE-LAB/teaching-material/blob/c333f1a00975abb44c4d44229aaa96dff878492f/Requirements-Engineering/RE-L08-Documentation--Model-based.pdf',
    sourceType: 'academic' as const,
  },
  etceL10: {
    label: 'ETCE-Lab — RE-L10 Validation (PDF)',
    url: 'https://github.com/ETCE-LAB/teaching-material/blob/c333f1a00975abb44c4d44229aaa96dff878492f/Requirements-Engineering/RE-L10-Validation.pdf',
    sourceType: 'academic' as const,
  },
  etceL11: {
    label: 'ETCE-Lab — RE-L11 Management (PDF)',
    url: 'https://github.com/ETCE-LAB/teaching-material/blob/c333f1a00975abb44c4d44229aaa96dff878492f/Requirements-Engineering/RE-L11_Management.pdf',
    sourceType: 'academic' as const,
  },
  etceL12: {
    label: 'ETCE-Lab — RE-L12 Traceability (PDF)',
    url: 'https://github.com/ETCE-LAB/teaching-material/blob/c333f1a00975abb44c4d44229aaa96dff878492f/Requirements-Engineering/RE-L12_Traceability.pdf',
    sourceType: 'academic' as const,
  },
  etceL13: {
    label: 'ETCE-Lab — RE-L13 Tool-Support (PDF)',
    url: 'https://github.com/ETCE-LAB/teaching-material/blob/c333f1a00975abb44c4d44229aaa96dff878492f/Requirements-Engineering/RE-L13_Tool-Support.pdf',
    sourceType: 'academic' as const,
  },
  mockPdfPtQ: {
    label: 'Simulado Oficial IREB PT-BR v3.3.1 — Questões (PDF)',
    url: '/study-guides/ireb-cpre-fl/ireb_practice_questions_pt_br_3.3.1.pdf',
    sourceType: 'pdf' as const,
  },
  mockPdfPtA: {
    label: 'Simulado Oficial IREB PT-BR v3.3.1 — Gabarito Comentado (PDF)',
    url: '/study-guides/ireb-cpre-fl/ireb_practice_answers_pt_br_3.3.1.pdf',
    sourceType: 'pdf' as const,
  },
};

const VIDEOS_CATALOG: Record<string, PlannerVideo[]> = {
  eu1: [
    {
      title: 'Engenharia de Requisitos — Introdução e Fundamentos',
      url: 'https://www.youtube.com/watch?v=Mjpj0YK5MRI',
      lang: 'PT-BR',
    },
    {
      title: 'OpenRE Lecture 1: Requirements Engineering Overview',
      url: 'https://www.youtube.com/watch?v=qENBiYaAXNE',
      lang: 'EN',
    },
    {
      title: 'Canal Oficial IREB — Roundtable Series',
      url: 'https://www.youtube.com/@IREB-International',
      lang: 'EN',
    },
  ],
  eu2: [
    {
      title: 'Engenharia de Requisitos — Introdução e Fundamentos',
      url: 'https://www.youtube.com/watch?v=Mjpj0YK5MRI',
      lang: 'PT-BR',
    },
    {
      title: 'OpenRE Course Completo — Birgit Penzenstadler (Playlist)',
      url: 'https://www.youtube.com/playlist?list=PLUgFMzuE8lQDeixpbP3s6EyQx8PiNdeQL',
      lang: 'EN',
    },
  ],
  eu3Text: [
    {
      title: 'Aulas YouTube: Linguagem Natural & Template SOPHIST (IREB)',
      url: 'https://www.youtube.com/results?search_query=IREB+CPRE+linguagem+natural+template+requisitos',
      lang: 'PT-BR',
    },
    {
      title: 'OpenRE: Frameworks and Standards',
      url: 'https://www.youtube.com/watch?v=fYAHXktQ2uI',
      lang: 'EN',
    },
  ],
  eu3Model: [
    {
      title: 'CPRE-FL — Aula 1 de Diagrama de Classes (série de 7 aulas)',
      url: 'https://www.youtube.com/watch?v=miQoqClivFE',
      lang: 'PT-BR',
    },
    {
      title: 'Aulas YouTube: Diagrama de Atividades UML (Fork, Join, Decisão)',
      url: 'https://www.youtube.com/results?search_query=diagrama+de+atividades+UML+fork+join+decisao',
      lang: 'PT-BR',
    },
    {
      title: 'OpenRE: Frameworks and Standards',
      url: 'https://www.youtube.com/watch?v=fYAHXktQ2uI',
      lang: 'EN',
    },
  ],
  eu4Elicit: [
    {
      title: 'Aulas YouTube: Modelo Kano & Técnicas de Elicitação IREB',
      url: 'https://www.youtube.com/results?search_query=modelo+kano+engenharia+de+requisitos+IREB',
      lang: 'PT-BR',
    },
    {
      title: 'OpenRE Course Completo — Elicitation & Negotiation (Playlist)',
      url: 'https://www.youtube.com/playlist?list=PLUgFMzuE8lQDeixpbP3s6EyQx8PiNdeQL',
      lang: 'EN',
    },
  ],
  valid: [
    {
      title: 'Aulas YouTube: Validação e Verificação de Requisitos IREB',
      url: 'https://www.youtube.com/results?search_query=validacao+e+verificacao+requisitos+IREB+CPRE',
      lang: 'PT-BR',
    },
    {
      title: 'Canal Oficial IREB — Testing meets RE & How to Write Good Requirements',
      url: 'https://www.youtube.com/@IREB-International',
      lang: 'EN',
    },
  ],
  eu5: [
    {
      title: 'OpenRE Lecture 1: Overview & Processes',
      url: 'https://www.youtube.com/watch?v=qENBiYaAXNE',
      lang: 'EN',
    },
    {
      title: 'Aulas YouTube: IREB CPRE Processos Linear vs Iterativo e Facetas',
      url: 'https://www.youtube.com/results?search_query=IREB+CPRE+processo+engenharia+de+requisitos+linear+iterativo',
      lang: 'PT-BR',
    },
    {
      title: 'Canal Oficial IREB — Agile meets RE',
      url: 'https://www.youtube.com/@IREB-International',
      lang: 'EN',
    },
  ],
  eu6: [
    {
      title: 'Aulas YouTube: Rastreabilidade Pré/Pós-ER e Baselines IREB',
      url: 'https://www.youtube.com/results?search_query=rastreabilidade+requisitos+pre+pos+IREB+baseline',
      lang: 'PT-BR',
    },
    {
      title: 'OpenRE Course Completo — Requirements Management (Playlist)',
      url: 'https://www.youtube.com/playlist?list=PLUgFMzuE8lQDeixpbP3s6EyQx8PiNdeQL',
      lang: 'EN',
    },
  ],
  eu7Exam: [
    {
      title: 'Aulas YouTube: Ferramentas de Engenharia de Requisitos IREB',
      url: 'https://www.youtube.com/results?search_query=IREB+CPRE+ferramentas+engenharia+de+requisitos',
      lang: 'PT-BR',
    },
    {
      title: 'IREB Cockpit — Webinars Oficiais e Autoavaliação',
      url: 'https://ireb.org/en/community/ireb-cockpit',
      lang: 'EN',
    },
  ],
};

interface GuideBlueprint {
  pdfUrl: string;
  explanationMd: string;
  references: PlannerReference[];
}

const GUIDES: Record<string, GuideBlueprint> = {
  eu1: {
    pdfUrl: '/study-guides/ireb-cpre-fl/01-EU1-Introducao-Contexto-e-Tipos-de-Requisitos.pdf',
    references: [OFFICIAL_REFS.syllabusPt, OFFICIAL_REFS.handbookPt, OFFICIAL_REFS.glossaryPt, OFFICIAL_REFS.etceL01, OFFICIAL_REFS.etceL02],
    explanationMd: `## 1. O que é um Requisito e o que é Engenharia de Requisitos (ER)

Segundo o **IREB CPRE-FL (EU 1)**, um **requisito** possui três definições complementares:
1. Uma **necessidade percebida por um stakeholder** (ou necessária para resolver um problema / alcançar um objetivo);
2. Uma **capacidade ou propriedade** que um sistema deve apresentar para satisfazer um contrato, norma ou especificação;
3. Uma **representação documentada** de uma necessidade, capacidade ou propriedade.

Já a **Engenharia de Requisitos (ER)** é uma **abordagem sistemática e disciplinada** para especificar e gerenciar requisitos, com quatro objetivos centrais:
- Conhecer e compreender os requisitos relevantes para o sistema;
- Alcançar **consenso** entre os stakeholders;
- **Documentar** os requisitos em conformidade com padrões definidos;
- **Gerenciar** sistematicamente os requisitos ao longo do ciclo de vida.

### As 4 Atividades Principais da ER
| Atividade | O que faz na prática |
| :--- | :--- |
| **1. Elicitação** | Descobrir requisitos junto a stakeholders, documentos e sistemas existentes. |
| **2. Documentação** | Registrar requisitos de forma clara (texto, modelos, protótipos) para criar entendimento compartilhado. |
| **3. Validação e Negociação** | Verificar se os requisitos refletem o desejo real e resolver conflitos entre partes interessadas. |
| **4. Gerenciamento** | Controlar IDs, atributos, versões, baselines, priorização, rastreabilidade e mudanças. |

## 2. Engenheiro de Requisitos: Papel vs. Cargo Formal

Um ponto clássico de prova: **"Engenheiro de Requisitos" é um PAPEL (conjunto de tarefas e responsabilidades), e NÃO necessariamente um cargo formal exclusivo**. Em times ágeis, o **Product Owner (PO)** costuma exercer esse papel; em projetos tradicionais, um Analista de Negócios, Analista de Sistemas ou Arquiteto assume essas responsabilidades.

## 3. Os 3 Tipos de Requisitos no IREB CPRE-FL

| Tipo | Definição Oficial IREB | Exemplos Práticos |
| :--- | :--- | :--- |
| **1. Requisitos Funcionais** | Descrevem o comportamento, resultado, processamento de dados ou funcionalidades que o sistema deve fornecer. | *"O sistema deve calcular o imposto da nota fiscal segundo a alíquota de destino."* |
| **2. Requisitos de Qualidade** | Especificam propriedades desejadas do sistema ou de suas funções (alinhados à **ISO/IEC 25010**: desempenho, usabilidade, segurança, confiabilidade, manutenibilidade, portabilidade). | *"O sistema deve responder à busca em até 2 segundos para 1.000 usuários simultâneos."* |
| **3. Restrições (Constraints)** | Requisitos organizacionais, técnicos, legais, regulatórios, de prazo ou orçamento que **limitam o espaço de solução**. **Em geral não são negociáveis pelo time técnico.** | *"O sistema deve ser implementado em Java 21 e cumprir a LGPD; entrega até 30/06."* |

> [!WARNING] Pegadinha clássica
> Prazo de entrega, linguagem obrigatória, legislação (LGPD) ou orçamento são **Restrições (Constraints)**, e não Requisitos Funcionais nem de Qualidade!

## 4. Sistema, Contexto, Ambiente e Limites (Fronteiras)

1. **Sistema (Escopo do Sistema):** tudo aquilo que o projeto **pode moldar, projetar e modificar** durante o desenvolvimento.
2. **Limite do Sistema (*System Boundary*):** separa o sistema a ser desenvolvido do seu contexto.
3. **Contexto do Sistema:** apenas a **parte relevante do ambiente** que influencia o sistema ou seus requisitos. **O Contexto NÃO é todo o universo!**
4. **Limite do Contexto (*Context Boundary*):** separa o contexto relevante do ambiente irrelevante.
5. **Zona Cinzenta:** área inicialmente incerta quanto a pertencer ao sistema ou ao contexto, que deve ser esclarecida na ER.`,
  },
  eu2: {
    pdfUrl: '/study-guides/ireb-cpre-fl/02-EU2-Os-9-Principios-Fundamentais-e-Glossario.pdf',
    references: [OFFICIAL_REFS.syllabusPt, OFFICIAL_REFS.handbookPt, OFFICIAL_REFS.principlesPoster, OFFICIAL_REFS.glossaryPt],
    explanationMd: `## 1. Os 9 Princípios Fundamentais da Engenharia de Requisitos (EU 2)

| # | Princípio | Ideia Central (O que cai na prova) |
| :-: | :--- | :--- |
| **1** | **Orientação a Valor** | Requisitos são um **MEIO** para gerar valor, **nunca um fim em si mesmos**. |
| **2** | **Partes Interessadas (Stakeholders)** | A ER visa satisfazer necessidades e desejos dos stakeholders relevantes. |
| **3** | **Entendimento Compartilhado** | Sucesso exige base comum de entendimento (**explícito e implícito**). |
| **4** | **Contexto** | Sistemas não podem ser compreendidos isoladamente do seu contexto. |
| **5** | **Problema – Requisito – Solução** | Formam uma tríade entrelaçada que co-evolui na prática. Decisões de solução geram novos requisitos! |
| **6** | **Validação** | **Requisitos não validados são inúteis.** |
| **7** | **Evolução** | Mudanças nos requisitos **não são acidentes**, são **o caso normal**. |
| **8** | **Inovação** | Atender apenas o óbvio não basta; a ER estimula soluções inovadoras. |
| **9** | **Trabalho Sistemático e Disciplinado** | Práticas disciplinadas e adaptadas ao contexto são indispensáveis. |

## 2. Entendimento Compartilhado & Glossário

- **Entendimento Explícito:** construído por especificações validadas, modelos, protótipos e **glossários**.
- **Entendimento Implícito:** vem de cultura, domínio e experiência compartilhada da equipe.
- **Falso Entendimento Compartilhado:** ocorre quando as pessoas **acreditam que concordam**, mas interpretam o mesmo termo de jeitos diferentes.

### Como combater: O Glossário
O **Glossário** elimina ambiguidades causadas por:
1. **Homônimos:** mesma palavra com sentidos diferentes em grupos distintos (ex.: *"cliente"* para Comercial vs. Suporte).
2. **Sinônimos:** palavras diferentes usadas para a mesma coisa (ex.: *"pedido"*, *"ordem"* e *"requisição"*).

> [!TIP] Regra de ouro
> Nem todo entendimento implícito precisa ser documentado por escrito (Princípio 1 — Valor). Só formalize o suficiente para eliminar riscos de falso entendimento.`,
  },
  eu3Text: {
    pdfUrl: '/study-guides/ireb-cpre-fl/03-EU3-Documentacao-Textual-Templates-e-Qualidade.pdf',
    references: [OFFICIAL_REFS.syllabusPt, OFFICIAL_REFS.handbookPt, OFFICIAL_REFS.etceL06, OFFICIAL_REFS.etceL07],
    explanationMd: `## 1. Produtos de Trabalho, Abstração e Detalhamento

- **Produtos de Trabalho (*Work Products*):** artefatos usados para documentar requisitos (Especificação de Requisitos, Backlog do Produto, Glossário, Modelos, Protótipos).
- **Nível de Abstração:** em artefatos pequenos, mantenha nível uniforme de abstração; em sistemas grandes, use múltiplos níveis organizados hierarquicamente.
- **Nível de Detalhamento:** aumente quando houver **alta criticidade/risco**, **pouca familiaridade** da equipe com o domínio, **baixo acesso a feedback** dos stakeholders ou **contrato formal**.

> [!IMPORTANT] Consequência de aumentar o detalhamento
> **Aumenta** o custo da especificação e **reduz** a liberdade dos implementadores, porém **diminui** o risco de interpretações erradas.

## 2. Linguagem Natural: Os 6 Defeitos Transformacionais

| Defeito | O que faz | Exemplo Ruim → Melhoria |
| :--- | :--- | :--- |
| **1. Nominalização** | Transforma verbo em substantivo escondendo quem executa a ação. | *"O cálculo do frete deve ocorrer."* → *"O sistema deve calcular o frete..."* |
| **2. Voz Passiva** | Omite o sujeito executor. | *"A senha deve ser criptografada."* → *"O sistema deve criptografar a senha..."* |
| **3. Verbos Incompletos** | Faltam complementos essenciais (para quem? quando?). | *"O sistema deve enviar alerta."* → *"O sistema deve enviar e-mail ao gerente em até 1 min."* |
| **4. Condições Implícitas** | Omite o "se / quando". | *"O sistema deve bloquear a conta."* → *"Após 5 erros, o sistema deve..."* |
| **5. Quantificadores Universais** | Uso absoluto de *"todos"*, *"sempre"*, *"nunca"*. | *"Todos os usuários sempre veem tudo."* |
| **6. Adjetivos Vagos** | Termos não testáveis (*"rápido"*, *"intuitivo"*, *"amigável"*). | Trocar por métricas verificáveis (*"em até 2s"*). |

## 3. Template SOPHIST (Chris Rupp) e Verbos Modais

> **[ \`<Condição>\` ] \`<Sujeito / O Sistema>\` \`<Verbo Modal>\` \`<Verbo de Processo>\` \`<Objeto>\` [ \`<Restrição>\` ]**

- **DEVE (\`SHALL\`):** obrigatório / mandatório;
- **DEVERIA (\`SHOULD\`):** altamente desejável;
- **PODE (\`MAY\`):** opcional / permitido.

## 4. Critérios de Qualidade: Individual vs. Conjunto

| Requisito Individual | Conjunto / Produto de Trabalho |
| :--- | :--- |
| **Adequado**, **Necessário**, **Não ambíguo**, **Completo**, **Compreensível**, **Verificável / Testável**. | **Consistente**, **Não redundante**, **Completo (escopo)**, **Modificável**, **Rastreável**, **Conforme**. |

*Lembre-se:* os critérios de qualidade **não** têm o mesmo peso em todos os projetos — dependem de risco, domínio e criticidade.`,
  },
  eu3Model: {
    pdfUrl: '/study-guides/ireb-cpre-fl/04-EU3-Modelagem-UML-DFD-e-Prototipacao.pdf',
    references: [OFFICIAL_REFS.syllabusPt, OFFICIAL_REFS.handbookPt, OFFICIAL_REFS.modelingEn, OFFICIAL_REFS.etceL08],
    explanationMd: `## 1. Modelos Descritivos vs. Prescritivos (Ponto Crítico #1)

- **Modelo Descritivo:** representa uma realidade **já existente** (processo atual, sistema legado).
- **Modelo Prescritivo:** especifica como o **sistema futuro deve ser** construído.
- **Vantagens vs. Linguagem Natural:** reduz ambiguidade, dá visão estruturada e expõe lacunas; porém exige conhecimento da notação e **complementa** (não elimina) o texto.

## 2. As 3 Perspectivas de Modelagem de Requisitos

| Perspectiva | O que modela | Diagramas IREB |
| :--- | :--- | :--- |
| **1. Informação / Dados** | Estrutura estática de conceitos, atributos e relacionamentos. | **Diagrama de Classes UML**, MER. |
| **2. Funcional** | Funções, serviços, atores e fluxo/transformação de dados. | **Casos de Uso UML**, **DFD**, **Diagrama de Contexto**. |
| **3. Comportamental / Dinâmica** | Estados, eventos, transições, controle de fluxo e paralelismo. | **Máquina de Estados UML**, **Diagrama de Atividades UML**, BPMN. |

## 3. Diagrama de Atividades UML (Decisão/Fusão vs. Fork/Join)

| Símbolo / Nó | Entradas | Saídas | Comportamento na Prova |
| :--- | :---: | :---: | :--- |
| **Decisão (*Decision* — losango)** | 1 | N | Segue **apenas UM** ramo cuja guarda \`[condição]\` for verdadeira. |
| **Fusão (*Merge* — losango)** | N | 1 | Reúne caminhos alternativos. **NÃO sincroniza nem espera outros fluxos!** |
| **Bifurcação (*Fork* — barra sólida)** | 1 | N | Dispara **TODOS** os ramos **em paralelo**. |
| **Junção (*Join* — barra sólida)** | N | 1 | **Barreira de sincronização:** só avança quando **TODOS** os fluxos paralelos de entrada chegarem! |

> [!CAUTION] Regra de Ouro do Join
> Uma atividade após o **Join** nunca executa enquanto faltar qualquer ramo paralelo anterior.

## 4. Casos de Uso, Estados, Classes e Prototipação

- **Casos de Uso:** Atores ficam **fora** do limite do sistema; casos de uso ficam **dentro**.
  - \`<<include>>\`: inclusão **obrigatória** (seta tracejada sai do **Base → Incluído**).
  - \`<<extend>>\`: extensão **opcional/condicional** (seta tracejada sai do **Extensor → Base**).
- **Máquina de Estados:** transição \`evento [guarda] / ação\` só dispara se estiver no estado origem, ocorrer o evento **e** a guarda for verdadeira.
- **Classes:** Agregação (losango vazio = todo-parte compartilhada) vs. Composição (losango preenchido = ciclo de vida dependente).
- **Protótipos:**
  - **Exploratório (descartável):** esclarece requisitos e é **descartado** depois.
  - **Evolutivo:** núcleo que evolui até virar o sistema final.
  - **Alta fidelidade:** mais próximo da tela real, porém mais caro e gera risco de o cliente achar que já está pronto.`,
  },
  eu4Elicit: {
    pdfUrl: '/study-guides/ireb-cpre-fl/05-EU4-Elicitacao-Kano-e-Resolucao-de-Conflitos.pdf',
    references: [OFFICIAL_REFS.syllabusPt, OFFICIAL_REFS.handbookPt, OFFICIAL_REFS.elicitationPt, OFFICIAL_REFS.etceL03, OFFICIAL_REFS.etceL04, OFFICIAL_REFS.etceL05],
    explanationMd: `## 1. As 3 Fontes de Requisitos (Ponto Crítico #2)

1. **Stakeholders** (usuários, clientes, operadores, reguladores, desenvolvedores, testadores);
2. **Documentos** (leis, normas, contratos, manuais, relatórios de falhas);
3. **Sistemas Existentes** (legados, sistemas vizinhos, concorrentes).

## 2. O Modelo de Kano

| Categoria Kano | Consciência | Se Ausente | Se Muito Presente | Técnicas Indicadas |
| :--- | :--- | :--- | :--- | :--- |
| **Básicos (*Dissatisfiers*)** | **Implícito / Subconsciente** | Muita insatisfação | Apenas evita insatisfação | **Observação, Aprendizagem, Arqueologia** |
| **Desempenho (*Satisfiers*)** | **Explícito / Consciente** | Insatisfação | Satisfação proporcional | **Entrevistas, Questionários** |
| **Encantamento (*Delighters*)** | **Inconsciente / Inovador** | Não gera insatisfação | **Alta satisfação** | **Criatividade, Analogia, Protótipos** |

## 3. Técnicas de Elicitação no IREB

- **Pesquisa (*Survey*):** Entrevistas e Questionários (requisitos conscientes).
- **Observação:**
  - **Observação de Campo:** observa o usuário trabalhando sem interferência ativa.
  - **Aprendizagem (*Apprenticeship*):** o Engenheiro de Requisitos **executa as tarefas** guiado pelo usuário-mestre para descobrir conhecimento tácito e restrições implícitas.
- **Criatividade:** Brainstorming, **Analogia** (importar solução de outro domínio), Mudança de Perspectiva, Workshops.
- **Baseadas em Artefatos:** Arqueologia de Sistemas, Leitura Baseada em Perspectivas e **Reutilização de Requisitos** *(no IREB, Reutilização É uma técnica válida de elicitação!)*.

## 4. Resolução de Conflitos

1. **Acordo (*Agreement* / Ganha-Ganha):** consenso colaborativo — gera os **efeitos MAIS PROLONGADOS e duradouros**!
2. **Compromisso (*Compromise*):** concessões mútuas até um meio-termo.
3. **Votação (*Voting*):** maioria vence (rápida, mas minoria pode ficar insatisfeita).
4. **Definição de Variantes:** parametriza o sistema para suportar visões distintas.
5. **Sobreposição / Imposição (*Overruling*):** decisão por autoridade (rápida, menor aceitação).`,
  },
  valid: {
    pdfUrl: '/study-guides/ireb-cpre-fl/06-EU4-EU7-Validacao-Verificacao-e-Revisoes.pdf',
    references: [OFFICIAL_REFS.syllabusPt, OFFICIAL_REFS.handbookPt, OFFICIAL_REFS.etceL10],
    explanationMd: `## 1. Validação vs. Verificação

- **Validação:** *"Estamos construindo o **sistema CERTO**?"* (atende às necessidades reais dos stakeholders).
- **Verificação:** *"Estamos construindo o **sistema CORRETAMENTE**?"* (segue normas, padrões, consistência e critérios formais).

## 2. Os 6 Princípios de Validação do IREB

1. **Envolvimento dos Stakeholders Corretos** (e revisores independentes);
2. **Separação entre Identificação e Correção de Defeitos** *(na reunião apenas registra os defeitos; corrige depois separadamente!)*;
3. **Validação a partir de Diferentes Visões / Perspectivas** (negócio, arquitetura, testes, jurídico);
4. **Mudança Adequada na Forma de Documentação** (ex.: transformar texto em diagrama revela lacunas);
5. **Construção de Artefatos de Desenvolvimento** (protótipos, mockups e casos de teste antecipados);
6. **Validação Repetida / Contínua** ao longo de todo o projeto.

## 3. Técnicas de Validação

- **Revisão Informal:** apontamentos livres de colegas/stakeholders.
- **Walkthrough:** o **autor conduz** a leitura passo a passo explicando aos participantes.
- **Inspeção:** técnica **mais formal e eficaz** para achar defeitos — papéis definidos (**Moderador, Autor, Leitor, Inspetores**) e uso de **Checklists**.
- **Leitura Baseada em Perspectivas (PBR):** cada revisor avalia sob uma lente específica.
- **Prototipação** e **Derivação de Casos de Teste** (se não dá para testar, o requisito tem defeito).`,
  },
  eu5: {
    pdfUrl: '/study-guides/ireb-cpre-fl/07-EU5-Processos-de-ER-Facetas-e-Fatores-de-Influencia.pdf',
    references: [OFFICIAL_REFS.syllabusPt, OFFICIAL_REFS.handbookPt, OFFICIAL_REFS.reAgilePt, OFFICIAL_REFS.etceL01],
    explanationMd: `## 1. Não Existe Processo Único de ER (Ponto Crítico #3)

O processo deve ser configurado conforme os **Fatores de Influência** do projeto:
- Volatilidade / volume esperado de mudanças nos requisitos;
- Criticidade e riscos do sistema;
- Complexidade do domínio e novidade tecnológica;
- Disponibilidade de feedback contínuo dos stakeholders;
- Restrições contratuais, legais e regulatórias;
- Competência e distribuição da equipe.

## 2. As 3 Facetas de Configuração de Processo de ER

| Faceta | Polo A | Polo B |
| :--- | :--- | :--- |
| **1. Tempo** | **Linear (Sequencial):** especifica antes de construir. | **Iterativo:** descobre e refina em ciclos curtos. |
| **2. Propósito** | **Exploratório:** descobre o que precisa ser construído (incerteza). | **Prescritivo:** especificação formal, contratual e vinculante. |
| **3. Público-Alvo** | **Orientado ao Cliente:** sob encomenda para cliente específico. | **Orientado ao Mercado:** produto comercial para mercado amplo. |

### Combinações Clássicas na Prova
- **Participativo (\`Iterativo + Exploratório\`):** alto volume de mudanças, incerteza alta e feedback frequente.
- **Contratual (\`Linear + Prescritivo + Orientado ao Cliente\`):** contrato de preço fixo, terceirização, ambiente altamente regulado, pouco acesso contínuo aos stakeholders.
- **Orientado a Produto (\`Iterativo + Orientado ao Mercado\`):** SaaS/produto padrão evoluído por releases.`,
  },
  eu6: {
    pdfUrl: '/study-guides/ireb-cpre-fl/08-EU6-Gerenciamento-Rastreabilidade-Baselines-e-Mudancas.pdf',
    references: [OFFICIAL_REFS.syllabusPt, OFFICIAL_REFS.handbookPt, OFFICIAL_REFS.managementPt, OFFICIAL_REFS.etceL11, OFFICIAL_REFS.etceL12],
    explanationMd: `## 1. IDs, Atributos, Visões e Priorização

- **Identificador Exclusivo (ID):** código único e **imutável** (nunca reutilizado mesmo se o requisito for excluído).
- **Atributos:** versão, autor, fonte, risco, prioridade, esforço, estabilidade e **estado no ciclo de vida** (*rascunho/draft, em revisão, aprovado, implementado, rejeitado*).
- **Visões (*Views*):** subconjuntos filtrados/ordenados para públicos específicos.
- **Priorização (2 grupos):**
  1. **Ad-hoc:** Ranking simples, Top-Ten, **MoSCoW** (*Must/Should/Could/Won't*), **100 Dólares**.
  2. **Analíticas:** Matriz Valor × Custo/Risco, **Wiegers**, **AHP**.

## 2. Rastreabilidade (*Traceability*)

1. **Pré-ER / Reversa / Para Trás (*Backward / Pre-RS*):** rastreia o requisito **DE VOLTA à origem** (stakeholder, lei, meta de negócio).
2. **Pós-ER / Direta / Para Frente (*Forward / Post-RS*):** rastreia o requisito **ADIANTE até os artefatos derivados** (arquitetura, código, casos de teste, manuais).
3. **Entre Requisitos:** dependências, conflitos e refinamentos.

## 3. Versão, Configuração, Baseline e Mudanças

- **Versão:** histórico de um requisito individual.
- **Configuração:** conjunto consistente de versões de artefatos relacionados.
- **Baseline (Linha de Base):** configuração **formalmente revisada e aprovada** como referência estável.
- **Mudança após Baseline:** exige Solicitação de Mudança → **Análise de Impacto** (custo, prazo, risco e dependências via rastreabilidade) → decisão formal (ex.: **CCB — Change Control Board**).`,
  },
  eu7Exam: {
    pdfUrl: '/study-guides/ireb-cpre-fl/09-EU7-Ferramentas-Pegadinhas-e-Estrategia-de-Prova.pdf',
    references: [OFFICIAL_REFS.syllabusPt, OFFICIAL_REFS.examRegEn, OFFICIAL_REFS.factsheetPt, OFFICIAL_REFS.etceL13, OFFICIAL_REFS.cockpit],
    explanationMd: `## 1. Ferramentas de ER (EU 7)

Ferramentas ajudam com IDs, versionamento, visões, rastreabilidade e gestão de mudanças, mas **nunca substituem um processo bem definido nem competência humana**.

### Ordem Obrigatória de Adoção de Ferramenta
1. **Definir o processo de ER primeiro**;
2. **Especificar os requisitos da ferramenta**;
3. **Avaliar ferramentas candidatas**;
4. **Executar um projeto piloto** antes da implantação ampla.

## 2. Regras Oficiais do Exame & Estratégia dos 3 Passes

- **45 questões em 75 minutos** (**máximo 100s/questão** — sua meta de treino é **85–90s**).
- **Nota de corte:** **≥ 70%** da pontuação total (questões valem 1, 2 ou 3 pontos).
- **Passe 1 (0–45 min):** responda as diretas; travou em 90s → marque e avance.
- **Passe 2 (45–65 min):** resolva diagramas/cenários mais longos.
- **Passe 3 (65–75 min):** revise marcadas e confira se preencheu o nº pedido nas questões múltiplas.

## 3. Top 10 Pegadinhas Finais do IREB
1. **Engenheiro de Requisitos** = papel, não cargo formal obrigatório.
2. **Contexto do Sistema** = apenas parte relevante do ambiente (não todo o universo).
3. **Restrição** (prazo, lei, linguagem) ≠ requisito de qualidade.
4. **Entendimento Compartilhado** = explícito e implícito.
5. **Mais detalhamento** = mais custo e menos liberdade do dev.
6. **Join (barra)** espera **TODOS** os fluxos paralelos; **Merge (losango)** não sincroniza.
7. **Protótipo Exploratório** = descartado; **Evolutivo** = vira produto.
8. **Reutilização** = técnica válida de elicitação no IREB.
9. **Acordo (*Agreement*)** = efeito mais prolongado na resolução de conflitos.
10. **Na Inspeção**, separe identificação do defeito da correção posterior.`,
  },
};

type DaySeedTuple = [
  day: number,
  week: number,
  unit: string,
  title: string,
  guideKey: keyof typeof GUIDES,
  videoKey: keyof typeof VIDEOS_CATALOG,
  topicId: string | null,
  practiceMode: PlannerPracticeMode,
  targetQ: number,
  targetSec: number,
  estMin: number,
  priority: PlannerPriority,
  objective: string
];

const DAYS_30: DaySeedTuple[] = [
  [1, 1, 'EU 1', 'Fundamentos, Papel do ER, 3 Tipos e Fronteiras', 'eu1', 'eu1', 'fundamentos-er', 'topic', 15, 110, 95, 'normal',
    'Consolidar definição de requisito, 4 atividades da ER, papel vs. cargo, tipos de requisitos (Funcional/Qualidade/Restrição) e Limite do Sistema vs. Contexto.'],
  [2, 1, 'EU 2', 'Os 9 Princípios, Entendimento Compartilhado e Glossário', 'eu2', 'eu2', 'fundamentos-er', 'topic', 15, 110, 95, 'normal',
    'Dominar os 9 Princípios Fundamentais da ER, Entendimento Explícito vs. Implícito, Falso Entendimento e papel do Glossário.'],
  [3, 1, 'EU 1 + EU 2', 'Revisão Ativa de Fundamentos + Bloco Cronometrado', 'eu1', 'eu1', 'fundamentos-er', 'topic', 14, 105, 70, 'normal',
    'Revisar erros históricos de Fundamentos (ID-001, ID-003, ID-008, ID-182) e fechar o bloco sem consultar IA antes.'],
  [4, 1, 'EU 3 (Textual)', 'Produtos de Trabalho, Abstração e Detalhamento', 'eu3Text', 'eu3Text', 'documentacao-qualidade', 'topic', 18, 105, 95, 'high',
    'Dominar Produtos de Trabalho (ID-055), Níveis de Abstração (ID-101) e trade-offs do Nível de Detalhamento (ID-102).'],
  [5, 1, 'EU 3 (Textual)', 'Linguagem Natural, Defeitos Transformacionais e SOPHIST', 'eu3Text', 'eu3Text', 'documentacao-qualidade', 'topic', 20, 105, 100, 'high',
    'Identificar voz passiva, nominalização, verbos incompletos e aplicar o Template SOPHIST + verbos modais (DEVE/DEVERIA/PODE).'],
  [6, 1, 'EU 3 (Qualidade)', 'Critérios de Qualidade (Individuais vs. Conjunto)', 'eu3Text', 'eu3Text', 'documentacao-qualidade', 'topic', 19, 100, 95, 'high',
    'Diferenciar os 6 critérios individuais dos critérios de conjunto/produto de trabalho e revisar erros (ID-014, ID-015, ID-145, ID-178).'],
  [7, 1, 'Checkpoint S1', 'Mini-Simulado Diagnóstico (EU 1–3, 20 questões)', 'eu3Text', 'eu7Exam', null, 'mock_exam', 20, 110, 75, 'high',
    'Testar autonomia real (SEM IA antes) em 20 questões mistas de EU 1, EU 2 e EU 3 Textual, mantendo tempo ≤ 110s por questão.'],

  [8, 2, 'EU 3 (Modelagem)', 'Modelos Descritivos vs. Prescritivos e 3 Perspectivas', 'eu3Model', 'eu3Model', 'modelagem-prototipacao', 'topic', 10, 110, 95, 'critical',
    'Atacar Ponto Crítico #1 (63,6%): finalidade de modelos (ID-153, ID-107, ID-152) e classificação nas 3 perspectivas (ID-176).'],
  [9, 2, 'EU 3 (Modelagem)', 'UML Atividades (Fork/Join), Estados, Casos de Uso e DFD', 'eu3Model', 'eu3Model', 'modelagem-prototipacao', 'topic', 10, 105, 105, 'critical',
    'Dominar Decision/Merge vs. Fork/Join no Diagrama de Atividades, transições em Estados, <<include>> vs. <<extend>> e DFD Nível 0.'],
  [10, 2, 'EU 3 (Modelagem)', 'Diagrama de Classes, Prototipação e Revisão Crítica', 'eu3Model', 'eu3Model', 'modelagem-prototipacao', 'error_review', 15, 100, 85, 'critical',
    'Consolidar multiplicidades, agregação/composição, protótipos exploratórios vs. evolutivos e refazer questões erradas de Modelagem.'],
  [11, 2, 'EU 4 (Elicitação)', 'Fontes de Requisitos, Stakeholders e Técnicas de Elicitação', 'eu4Elicit', 'eu4Elicit', 'elicitacao-conflitos', 'topic', 15, 105, 95, 'critical',
    'Atacar Ponto Crítico #2 (63,8%): as 3 fontes, stakeholders (ID-186) e técnicas (Observação vs. Aprendizagem, Analogia, Reutilização).'],
  [12, 2, 'EU 4 (Kano)', 'Modelo de Kano + Resolução de Conflitos', 'eu4Elicit', 'eu4Elicit', 'elicitacao-conflitos', 'topic', 15, 100, 100, 'critical',
    'Dominar as 3 curvas do Modelo de Kano (ID-210, ID-163), tipos de conflito e as 5 técnicas de resolução (Acordo vs. Compromisso vs. Imposição).'],
  [13, 2, 'EU 4 (Revisão)', 'Cirurgia de Erros: Elicitação, Kano e Conflitos', 'eu4Elicit', 'eu4Elicit', 'elicitacao-conflitos', 'error_review', 15, 95, 85, 'critical',
    'Refazer do zero as questões erradas de elicitacao-conflitos (ID-073, ID-162, ID-209, ID-210, ID-163) buscando ≥ 80% sem auxílio.'],
  [14, 2, 'Simulado #1', 'SIMULADO COMPLETO #1 (Cronometrado: 45q em 75 min)', 'eu3Model', 'eu7Exam', null, 'mock_exam', 45, 100, 105, 'critical',
    'Primeiro simulado completo cronometrado da jornada! Treinar gestão de tempo (≤ 100s/questão) e medir linha de base real sem IA.'],

  [15, 3, 'EU 4 / EU 7', 'Validação vs. Verificação, 6 Princípios e Revisões', 'valid', 'valid', 'validacao-verificacao', 'topic', 12, 100, 85, 'high',
    'Decorar os 6 Princípios de Validação (separar identificação de correção) e diferenciar Walkthrough, Inspeção, PBR e Casos de Teste.'],
  [16, 3, 'EU 5 (Processos)', 'Processos de ER: 3 Facetas e Fatores de Influência', 'eu5', 'eu5', 'processos-ferramentas', 'topic', 15, 100, 95, 'critical',
    'Atacar Ponto Crítico #3 (64,5%): Tempo (Linear/Iterativo), Propósito (Exploratório/Prescritivo), Público (Cliente/Mercado) e ID-042/ID-126.'],
  [17, 3, 'EU 7 (Ferramentas)', 'Seleção e Implantação de Ferramentas + Revisão EU 5', 'eu7Exam', 'eu7Exam', 'processos-ferramentas', 'topic', 15, 95, 85, 'critical',
    'Dominar a sequência processo → requisitos → avaliação → piloto e fechar as 25 questões de processos-ferramentas.'],
  [18, 3, 'EU 6 (Gestão)', 'IDs Exclusivos, Atributos, Visões e Priorização', 'eu6', 'eu6', 'gerenciamento-requisitos', 'topic', 20, 95, 95, 'high',
    'Dominar atributos, ciclo de vida, visões filtradas e os 2 grupos de priorização (ID-175: Ad-hoc vs. Analíticas).'],
  [19, 3, 'EU 6 (Rastreab.)', 'Rastreabilidade Pré/Pós-ER, Baselines e Mudanças', 'eu6', 'eu6', 'gerenciamento-requisitos', 'topic', 21, 95, 100, 'high',
    'Dominar Pré-ER (para trás/origem) vs. Pós-ER (para frente/derivados), Versão vs. Configuração vs. Baseline, Análise de Impacto e CCB.'],
  [20, 3, 'EU 5–7', 'Cirurgia de Erros: Gestão, Processos e Validação', 'eu6', 'eu6', null, 'error_review', 20, 95, 85, 'high',
    'Refazer todas as questões erradas de EU 5, EU 6 e EU 7 com foco em leitura atenta e eliminação de distratores.'],
  [21, 3, 'Simulado #2', 'SIMULADO COMPLETO #2 (Cronometrado: 45q em 75 min)', 'eu7Exam', 'eu7Exam', null, 'mock_exam', 45, 95, 95, 'high',
    'Simulado #2: meta ≥ 73% autônomo e tempo médio ≤ 95s/questão aplicando a técnica dos 3 passes.'],

  [22, 4, 'Leve (Natal)', 'Revisão Leve: Flashcards & Top 10 Pegadinhas', 'eu7Exam', 'eu1', null, 'light_review', 10, 95, 40, 'light',
    'Dia leve: leitura rápida das 10 pegadinhas + 10 questões curtas apenas para manter o ritmo ativo.'],
  [23, 4, 'Oficial IREB', 'Simulado Oficial IREB PT-BR v3.3.1 (PDF Oficial)', 'eu7Exam', 'eu7Exam', null, 'official_pdf', 45, 100, 110, 'critical',
    'Resolver em condições reais o PDF oficial ireb_practice_questions_pt_br_3.3.1.pdf em 75 min e só depois conferir o gabarito oficial.'],
  [24, 4, 'Críticos #1/#2/#3', 'Mutirão nos 3 Tópicos Mais Fracos', 'eu3Model', 'eu3Model', 'modelagem-prototipacao', 'error_review', 25, 90, 95, 'critical',
    'Ataque focado nos 3 tópicos abaixo de 65% (Modelagem, Elicitação e Processos): garantir ≥ 80% em cada um hoje.'],
  [25, 4, 'Simulado #3', 'SIMULADO COMPLETO #3 (Meta: ≥ 76% e ≤ 90s/q)', 'eu7Exam', 'eu7Exam', null, 'mock_exam', 45, 90, 105, 'high',
    'Aplicar estratégia dos 3 passes (0-45 / 45-65 / 65-75 min). Registrar todo erro para cirurgia imediata.'],
  [26, 4, 'EU 3 + EU 6', 'Refino de Documentação/Qualidade e Gestão', 'eu3Text', 'eu3Text', 'documentacao-qualidade', 'topic', 25, 90, 90, 'normal',
    'Treinar os dois maiores blocos em quantidade de questões do banco para blindar acertos fáceis e médios.'],
  [27, 4, 'Simulado #4', 'SIMULADO COMPLETO #4 (Ritmo de Prova Oficial)', 'eu7Exam', 'eu7Exam', null, 'mock_exam', 45, 88, 105, 'high',
    'Simulado #4: buscar consistência acima de 78% autônomo e zero questões deixadas em branco por falta de tempo.'],
  [28, 4, 'Revisão Geral', 'Zerar Caderno de Erros + Revisão Rápida', 'eu7Exam', 'eu7Exam', null, 'error_review', 20, 88, 60, 'light',
    'Refazer as 20 questões mais difíceis em Revisão de Erros e zerar pendências da repetição espaçada.'],
  [29, 4, 'Simulado #5', 'SIMULADO COMPLETO #5 — Teste Final de Prontidão', 'eu7Exam', 'eu7Exam', null, 'mock_exam', 45, 85, 100, 'critical',
    'Último simulado completo antes da prova. Meta de prontidão: ≥ 80% de acerto sem ajuda e tempo total ≤ 68 minutos!'],
  [30, 4, 'Véspera', 'Revisão Leve de Véspera e Descanso Mental', 'eu7Exam', 'eu7Exam', null, 'light_review', 0, 90, 35, 'light',
    'Não fazer simulado pesado hoje! Reler apenas o Quadro das 10 Pegadinhas, os 9 Princípios e os 6 Princípios de Validação e descansar.'],
];

function buildDayChecklist(day: number, targetQ: number, targetSec: number, mode: PlannerPracticeMode): PlannerChecklistItem[] {
  const step3 =
    mode === 'official_pdf'
      ? `Resolver as 45 questões do PDF oficial em 75 min (SEM consultar IA antes)`
      : mode === 'mock_exam'
      ? `Fazer Simulado completo (${targetQ}q) cronometrado em ${targetSec}s/q na aba Simulados (SEM IA)`
      : mode === 'light_review' && targetQ === 0
      ? `Reler 9 Princípios, 6 Princípios de Validação e Top 10 Pegadinhas (sem bateria pesada)`
      : mode === 'error_review'
      ? `Refazer ${targetQ} questões erradas na aba Estudar/Revisão (meta ≤ ${targetSec}s/q, SEM IA)`
      : `Resolver ${targetQ} questões do tópico na aba Estudar (meta ≤ ${targetSec}s/q, SEM IA antes)`;

  return [
    { id: `d${day}-c1`, text: 'Ler a explicação teórica completa e consultar as referências oficiais', done: false },
    { id: `d${day}-c2`, text: 'Assistir à videoaula recomendada antes de partir para as questões', done: false },
    { id: `d${day}-c3`, text: step3, done: false },
    { id: `d${day}-c4`, text: 'Analisar erros apenas após finalizar e anotar lições aprendidas', done: false },
  ];
}

export function buildIreb30DayBlueprint(startDateIso = '2026-12-04'): {
  plan: BlueprintPlanMeta;
  items: BlueprintItemSeed[];
} {
  const items: BlueprintItemSeed[] = DAYS_30.map((entry, idx) => {
    const [day, week, unit, title, guideKey, videoKey, topicId, mode, targetQ, targetSec, estMin, priority, objective] = entry;
    const guide = GUIDES[guideKey];
    const pdfUrl = day === 23 ? '/study-guides/ireb-cpre-fl/ireb_practice_questions_pt_br_3.3.1.pdf' : guide.pdfUrl;
    const refs = day === 23 ? [OFFICIAL_REFS.mockPdfPtQ, OFFICIAL_REFS.mockPdfPtA, ...guide.references] : guide.references;

    return {
      dayNumber: day,
      weekNumber: week,
      scheduledDate: addDaysIso(startDateIso, idx),
      unitLabel: unit,
      title,
      objective,
      priority,
      estimatedMinutes: estMin,
      topicId,
      practiceMode: mode,
      targetQuestions: targetQ,
      targetSecondsPerQ: targetSec,
      explanationMd: guide.explanationMd,
      pdfUrl,
      videos: VIDEOS_CATALOG[videoKey],
      references: refs,
      checklist: buildDayChecklist(day, targetQ, targetSec, mode),
    };
  });

  return {
    plan: {
      title: 'Plano de Guerra 30 Dias — IREB CPRE-FL',
      goalSummary:
        'Sair de 69,4% (com apoio de IA) e 177s/questão para ≥ 78% autônomo em ≤ 90s/questão, atacando Modelagem (63,6%), Elicitação (63,8%) e Processos (64,5%) + 5 simulados cronometrados.',
      startDate: startDateIso,
      targetDate: addDaysIso(startDateIso, 29),
      dailyMinutes: 90,
    },
    items,
  };
}

export function buildGenericFallbackPlan(params: {
  trackTitle: string;
  trackCategory: string;
  startDate: string;
  durationDays: number;
  dailyMinutes: number;
  topics: Array<{ id: string; name: string; description?: string }>;
  focusNotes?: string;
}): {
  plan: BlueprintPlanMeta;
  items: BlueprintItemSeed[];
} {
  const days = Math.max(7, Math.min(60, params.durationDays));
  const topicPool =
    params.topics.length > 0
      ? params.topics
      : [{ id: 'geral', name: `${params.trackTitle} — Núcleo Principal`, description: 'Conteúdo base da trilha' }];

  const items: BlueprintItemSeed[] = [];
  for (let i = 0; i < days; i++) {
    const dayNumber = i + 1;
    const weekNumber = Math.floor(i / 7) + 1;
    const scheduledDate = addDaysIso(params.startDate, i);
    const isExamDay = dayNumber % 7 === 0 || dayNumber === days;
    const isReviewDay = !isExamDay && dayNumber % 4 === 0;
    const topic = topicPool[i % topicPool.length];
    const qEncoded = encodeURIComponent(`${params.trackTitle} ${topic.name} aula`);

    if (isExamDay) {
      items.push({
        dayNumber,
        weekNumber,
        scheduledDate,
        unitLabel: `Semana ${weekNumber}`,
        title: dayNumber === days ? `Simulado Final de Prontidão — ${params.trackTitle}` : `Simulado Semanal #${weekNumber}`,
        objective: `Consolidar os tópicos da Semana ${weekNumber} em ritmo cronometrado sem consultar IA durante a resolução.`,
        priority: 'high',
        estimatedMinutes: params.dailyMinutes,
        topicId: null,
        practiceMode: 'mock_exam',
        targetQuestions: 30,
        targetSecondsPerQ: 100,
        explanationMd: `## Roteiro do Simulado Semanal (${params.trackTitle})\n\n1. Resolva a bateria completa em tempo controlado sem material de apoio.\n2. Classifique cada erro por causa raiz (lacuna teórica, pegadinha de banca ou falta de tempo).\n3. Alimente seu Segundo Cérebro em \`/cerebro\` com os conceitos mais cobrados.`,
        pdfUrl: null,
        videos: [
          {
            title: `Buscar revisões: ${params.trackTitle}`,
            url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${params.trackTitle} revisão questões`)}`,
            lang: 'PT-BR',
          },
        ],
        references: [{ label: `Trilha ${params.trackTitle} — Segundo Cérebro`, url: '/cerebro', sourceType: 'official' }],
        checklist: buildDayChecklist(dayNumber, 30, 100, 'mock_exam'),
      });
      continue;
    }

    const mode: PlannerPracticeMode = isReviewDay ? 'error_review' : 'topic';
    const title = isReviewDay ? `Revisão Espaçada & Erros: ${topic.name}` : `Estudo + Prática: ${topic.name}`;
    items.push({
      dayNumber,
      weekNumber,
      scheduledDate,
      unitLabel: topic.name.slice(0, 40),
      title,
      objective: topic.description?.trim() || `Dominar teoria, pontos-chave e resolução de questões sobre ${topic.name}.`,
      priority: isReviewDay ? 'high' : 'normal',
      estimatedMinutes: params.dailyMinutes,
      topicId: topic.id === 'geral' ? null : topic.id,
      practiceMode: mode,
      targetQuestions: 15,
      targetSecondsPerQ: 100,
      explanationMd: `## ${topic.name}\n\n${topic.description || 'Estude os conceitos centrais desta disciplina no Segundo Cérebro ou material base antes de iniciar as questões.'}\n\n### Roteiro Recomendado\n- Revise o mapa de conceitos da trilha em \`/cerebro\`.\n- Assista a uma videoaula introdutória objetiva (15–25 min).\n- Resolva 15 questões cronometradas sem auxílio prévio.\n${params.focusNotes ? `\n> [!NOTE] Foco configurado\n> ${params.focusNotes}` : ''}`,
      pdfUrl: null,
      videos: [
        {
          title: `Videoaulas no YouTube: ${topic.name}`,
          url: `https://www.youtube.com/results?search_query=${qEncoded}`,
          lang: 'PT-BR',
        },
      ],
      references: [{ label: `Materiais da trilha no Segundo Cérebro`, url: '/cerebro', sourceType: 'official' }],
      checklist: buildDayChecklist(dayNumber, 15, 100, mode),
    });
  }

  return {
    plan: {
      title: `Cronograma ${days} Dias — ${params.trackTitle}`,
      goalSummary: params.focusNotes?.trim() || `Plano estruturado para ${params.trackTitle} (${params.trackCategory}) com ciclos de teoria, vídeo, prática cronometrada e simulados semanais.`,
      startDate: params.startDate,
      targetDate: addDaysIso(params.startDate, days - 1),
      dailyMinutes: params.dailyMinutes,
    },
    items,
  };
}
