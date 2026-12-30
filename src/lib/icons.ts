// Ícone de cada coisa pelo nome dela. A pessoa pode trocar; ninguém precisa escolher.
import {
  Baby, Banknote, BookOpen, Bot, BriefcaseBusiness, Bus, Car, Church, CreditCard, Droplet, Dumbbell, FileText, Flame, Fuel, Gamepad2,
  Gift, GraduationCap, HandCoins, HeartPulse, House, Landmark, Music, PawPrint, PiggyBank, Pill, Plane, Receipt, Repeat, Scissors,
  ShieldCheck, Shirt, ShoppingCart, Smartphone, Sofa, SquareParking, Store, Ticket, Tv, Utensils, Wifi, Wrench, Zap, type LucideIcon,
} from 'lucide-react';

export interface IconDef { key: string; label: string; Icon: LucideIcon; words: RegExp }

/** Na ordem em que se testa: o mais específico antes. */
export const ICONS: IconDef[] = [
  { key: 'estacionamento', label: 'Vaga', Icon: SquareParking, words: /estacion|garagem|\bvaga|parking/ },
  { key: 'seguro', label: 'Seguro', Icon: ShieldCheck, words: /segur|protec/ },
  { key: 'saude', label: 'Saúde', Icon: HeartPulse, words: /saude|medic|clinic|hospital|unimed|amil|terapia|psic|dentist|odonto|plano de|convenio/ },
  { key: 'remedio', label: 'Remédio', Icon: Pill, words: /farmac|remedio|drogaria/ },
  { key: 'academia', label: 'Academia', Icon: Dumbbell, words: /academia|total ?pass|gym|wellhub|smart ?fit|pilates|crossfit|esporte|treino/ },
  { key: 'salario', label: 'Salário', Icon: BriefcaseBusiness, words: /salario|holerite|pagamento empresa|\bpro ?labore|freela|trabalho/ },
  { key: 'emprestimo', label: 'Empréstimo', Icon: HandCoins, words: /emprest|consorc|financiam|divida|acordo|parcelament/ },
  { key: 'tv', label: 'TV e filmes', Icon: Tv, words: /\btv\b|netflix|streaming|disney|\bmax\b|hbo|prime|globoplay|youtube|cinema|televis/ },
  { key: 'musica', label: 'Música', Icon: Music, words: /spotify|music|deezer/ },
  { key: 'ia', label: 'Aplicativo', Icon: Bot, words: /claude|chat ?gpt|openai|copilot|gemini|\bia\b|software|assinatura de app/ },
  { key: 'internet', label: 'Internet', Icon: Wifi, words: /internet|fibra|wi ?fi|banda larga|\bnet\b/ },
  { key: 'celular', label: 'Celular', Icon: Smartphone, words: /claro|vivo\b|\btim\b|\boi\b|celular|telefon|icloud|google one/ },
  { key: 'luz', label: 'Luz', Icon: Zap, words: /\bluz\b|energia|enel|cpfl|eletric|light\b/ },
  { key: 'agua', label: 'Água', Icon: Droplet, words: /\bagua\b|sabesp|saneamento|semasa/ },
  { key: 'gas', label: 'Gás', Icon: Flame, words: /\bgas\b|comgas|botijao/ },
  { key: 'combustivel', label: 'Combustível', Icon: Fuel, words: /combust|gasolin|\bposto\b|etanol/ },
  { key: 'casa', label: 'Casa', Icon: House, words: /alugue|condomin|\bcasa\b|moradia|iptu|apartament|predio|imovel/ },
  { key: 'moveis', label: 'Móveis', Icon: Sofa, words: /movei|decorac|eletrodom/ },
  { key: 'pet', label: 'Pet', Icon: PawPrint, words: /\bpet|cachorro|\bgato|veterin|racao/ },
  { key: 'crianca', label: 'Criança', Icon: Baby, words: /bebe|crianc|filh|creche|fralda/ },
  { key: 'estudo', label: 'Estudo', Icon: GraduationCap, words: /escola|faculdade|curso|educa|ingles|mensalidade|estudo/ },
  { key: 'livro', label: 'Livros', Icon: BookOpen, words: /livr|leitura|jornal|revista/ },
  { key: 'carro', label: 'Carro', Icon: Car, words: /carro|ipva|veiculo|moto\b|\buber|\b99\b|sem parar|pedagio|oficina/ },
  { key: 'transporte', label: 'Transporte', Icon: Bus, words: /transport|onibus|\bmetro\b|\btrem\b|bilhete/ },
  { key: 'mercado', label: 'Mercado', Icon: ShoppingCart, words: /mercado|feira|supermerc|hortifr/ },
  { key: 'comida', label: 'Comida', Icon: Utensils, words: /restaurant|comida|aliment|lanch|ifood|padaria|delivery|\bbar\b|refeic/ },
  { key: 'roupa', label: 'Roupas', Icon: Shirt, words: /roupa|vestu|calcad|lavand/ },
  { key: 'beleza', label: 'Beleza', Icon: Scissors, words: /beleza|cabel|salao|barb|estetic|\bunha|cosmet/ },
  { key: 'viagem', label: 'Viagem', Icon: Plane, words: /viage|passage|hotel|ferias|turism/ },
  { key: 'jogo', label: 'Jogos', Icon: Gamepad2, words: /\bjogo|game|playstation|xbox|steam/ },
  { key: 'lazer', label: 'Lazer', Icon: Ticket, words: /lazer|ingress|show|evento|divers|passeio/ },
  { key: 'presente', label: 'Presente', Icon: Gift, words: /present|doac|festa|aniver/ },
  { key: 'igreja', label: 'Igreja', Icon: Church, words: /igreja|dizimo|oferta/ },
  { key: 'investimento', label: 'Guardar', Icon: PiggyBank, words: /invest|poupan|reserva|guardar|previdenc/ },
  { key: 'servico', label: 'Serviços', Icon: Wrench, words: /servic|manutenc|conserto|faxina|diarista|reforma/ },
  { key: 'banco', label: 'Banco', Icon: Landmark, words: /banco|tarifa|juros|\biof\b|imposto|\btaxa|\bdas\b|\bmei\b/ },
  { key: 'cartao', label: 'Cartão', Icon: CreditCard, words: /cartao|fatura|anuidade/ },
  { key: 'compras', label: 'Compras', Icon: Store, words: /compra|loja|shopping|amazon/ },
  { key: 'dinheiro', label: 'Dinheiro', Icon: Banknote, words: /dinheiro|renda|receb|reembols|\bvenda|pensao|mesada/ },
  { key: 'assinatura', label: 'Assinatura', Icon: Repeat, words: /assinatura|clube|mensal/ },
  { key: 'documento', label: 'Documento', Icon: FileText, words: /contador|cartorio|documento|contrato/ },
  { key: 'conta', label: 'Conta', Icon: Receipt, words: /\bconta\b|boleto/ },
];

const BY_KEY = new Map(ICONS.map((i) => [i.key, i]));
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** O desenho que a pessoa escolheu, ou vazio: as categorias antigas guardam nomes que não estão na lista. */
export const chosenIcon = (key?: string | null): string => (key && BY_KEY.has(key) ? key : '');

const find = (text: string): IconDef | undefined => ICONS.find((i) => i.words.test(plain(text)));

/** O escolhido; senão pelo nome; senão pela categoria. */
export const iconFor = (name: string, chosen?: string | null, category = ''): IconDef | undefined =>
  BY_KEY.get(chosen ?? '') ?? find(name) ?? (category ? find(category) : undefined);

export const FALLBACK_ICON: Record<'income' | 'expense', LucideIcon> = { income: Banknote, expense: Receipt };
