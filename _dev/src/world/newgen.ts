/* ============================================================
 * 足球总监模拟器 · NEWGEN
 * 可复现的随机新星 / 职员 / 新生代教练生成器。
 * 不替代真实数据库：真实池择优使用，随机池保证长赛季持续供给。
 * ============================================================ */
const NEWGEN = (() => {
  const POS_WEIGHTS = [
    ["门将", 8],
    ["中卫", 20],
    ["边后卫", 18],
    ["后腰", 12],
    ["中场", 16],
    ["边锋", 16],
    ["前锋", 10],
  ];
  const TAGS_BY_POSITION = {
    门将: ["传控渗透", "高位逼抢", "快速防反", "边路传中"],
    中卫: ["高位逼抢", "传控渗透", "快速防反", "三中卫翼卫", "边路传中"],
    边后卫: ["高位逼抢", "快速防反", "传控渗透", "三中卫翼卫", "边路传中"],
    后腰: ["传控渗透", "高位逼抢", "快速防反", "三中卫翼卫"],
    中场: ["传控渗透", "高位逼抢", "快速防反", "边路传中"],
    边锋: ["高位逼抢", "快速防反", "传控渗透", "边路传中"],
    前锋: ["快速防反", "传控渗透", "高位逼抢", "边路传中", "三中卫翼卫"],
  };
  const TECH_TRAITS_BY_POSITION = {
    门将: ["长传调度", "稳健处理"],
    中卫: ["果断放铲", "长传调度", "领袖"],
    边后卫: ["积极前插", "右路突击", "左路突击"],
    后腰: ["中场节拍器", "果断放铲", "长传调度"],
    中场: ["直塞好手", "远射威胁", "长传调度", "回撤接应"],
    边锋: ["盘带推进", "左路突击", "右路突击", "人球分过", "中路突破"],
    前锋: ["反越位", "无球穿插", "远射威胁"],
  };
  const NAMES = {
    south_america: {
      first: [
        "Thiago",
        "Matheus",
        "Lucas",
        "Gabriel",
        "Rafael",
        "Santiago",
        "Matías",
        "Joaquín",
        "Lautaro",
        "Enzo",
        "Valentín",
        "Emiliano",
        "Diego",
        "Tomás",
        "Bruno",
        "Iago",
        "Dário",
        "Afonso",
        "Pedro",
        "Nuno",
        "Leonardo",
        "Rodrigo",
        "Vicente",
        "Esteban",
        "Nicolás",
        "Felipe",
        "Andrés",
        "Mauricio",
        "Julián",
        "Agustín",
      ],
      last: [
        "Silva",
        "Santos",
        "Oliveira",
        "Souza",
        "Lima",
        "Pereira",
        "Costa",
        "Ferreira",
        "Rodrigues",
        "Almeida",
        "Carvalho",
        "Araújo",
        "Ribeiro",
        "Gomes",
        "Martins",
        "Rocha",
        "Barbosa",
        "Teixeira",
        "Cardoso",
        "Dias",
        "Castro",
        "Campos",
        "Monteiro",
        "Mendes",
        "Freitas",
        "Moura",
        "Nunes",
        "Batista",
        "Fonseca",
        "Pires",
        "Farias",
        "Macedo",
        "Lopes",
        "Tavares",
        "Guimarães",
        "Barreto",
        "Siqueira",
        "Viana",
        "Medina",
        "Rojas",
        "Sosa",
        "Molina",
        "Cabrera",
        "Herrera",
        "Cordero",
        "Salgado",
        "Vidal",
        "Acosta",
        "Duarte",
        "Nogueira",
      ],
    },
    eredivisie: {
      first: [
        "Bram",
        "Cas",
        "Daan",
        "Dirk",
        "Finn",
        "Gijs",
        "Hugo",
        "Jelle",
        "Jens",
        "Jesse",
        "Joep",
        "Joris",
        "Koen",
        "Lars",
        "Luc",
        "Maarten",
        "Mees",
        "Milan",
        "Nick",
        "Niels",
        "Noah",
        "Pepijn",
        "Ruben",
        "Sander",
        "Sem",
        "Sjoerd",
        "Stijn",
        "Teun",
        "Thijs",
        "Tim",
        "Wessel",
        "Willem",
      ],
      last: [
        "Bakker",
        "Berg",
        "Brouwer",
        "de Boer",
        "de Bruijn",
        "de Graaf",
        "de Groot",
        "de Haan",
        "de Jong",
        "de Wit",
        "Dekker",
        "Dijkstra",
        "Donker",
        "Evers",
        "Faber",
        "Franke",
        "Hoekstra",
        "Jacobs",
        "Jansen",
        "Koster",
        "Kuijpers",
        "Laan",
        "Maas",
        "Meijer",
        "Mol",
        "Mulder",
        "Nijhof",
        "Oosterhuis",
        "Peeters",
        "Prins",
        "Rietveld",
        "Sanders",
        "Schenk",
        "Schouten",
        "Smit",
        "Smits",
        "Steenbergen",
        "Tijssen",
        "van Beek",
        "van Dam",
        "van Leeuwen",
        "van Loon",
        "van Rijn",
        "van Vliet",
        "Vermeer",
        "Visser",
        "Vos",
        "Willems",
        "Wolters",
      ],
    },
    primeira: {
      first: [
        "Afonso",
        "Álvaro",
        "André",
        "António",
        "Bento",
        "Bernardo",
        "Dário",
        "Diogo",
        "Duarte",
        "Eduardo",
        "Filipe",
        "Francisco",
        "Frederico",
        "Gonçalo",
        "Guilherme",
        "Gustavo",
        "Henrique",
        "Hugo",
        "Ivo",
        "João",
        "José",
        "Leonardo",
        "Lourenço",
        "Luís",
        "Manuel",
        "Marcelo",
        "Martim",
        "Mateus",
        "Miguel",
        "Nuno",
        "Paulo",
        "Pedro",
        "Rafael",
        "Rodrigo",
        "Rúben",
        "Salvador",
        "Santiago",
        "Simão",
        "Teodoro",
        "Tiago",
        "Tomás",
        "Vasco",
        "Vicente",
      ],
      last: [
        "Abreu",
        "Azevedo",
        "Barros",
        "Bastos",
        "Batista",
        "Borges",
        "Branco",
        "Brito",
        "Campos",
        "Cardoso",
        "Carvalho",
        "Castro",
        "Coelho",
        "Correia",
        "Costa",
        "Cunha",
        "Dias",
        "Domingues",
        "Duarte",
        "Esteves",
        "Faria",
        "Fernandes",
        "Ferreira",
        "Figueiredo",
        "Fonseca",
        "Freitas",
        "Gomes",
        "Gonçalves",
        "Guerreiro",
        "Henriques",
        "Leal",
        "Leite",
        "Lima",
        "Lopes",
        "Lourenço",
        "Macedo",
        "Machado",
        "Maia",
        "Marques",
        "Martins",
        "Matos",
        "Melo",
        "Mendes",
        "Miranda",
        "Monteiro",
        "Moreira",
        "Mota",
        "Moura",
        "Nascimento",
        "Neves",
        "Nogueira",
        "Nunes",
        "Oliveira",
        "Pacheco",
        "Paiva",
        "Paredes",
        "Pereira",
        "Pinto",
        "Pires",
        "Queirós",
        "Ramos",
        "Reis",
        "Ribeiro",
        "Rocha",
        "Rodrigues",
        "Rosa",
        "Salgado",
        "Santos",
        "Sequeira",
        "Serra",
        "Silva",
        "Simões",
        "Sousa",
        "Tavares",
        "Teixeira",
        "Torres",
        "Valente",
        "Varela",
        "Vaz",
        "Veiga",
        "Ventura",
        "Vieira",
      ],
    },
    championship: {
      first: [
        "Alfie",
        "Archie",
        "Callum",
        "Charlie",
        "Ethan",
        "Finley",
        "Freddie",
        "George",
        "Isaac",
        "Jamie",
        "Lewis",
        "Louie",
        "Max",
        "Oliver",
        "Oscar",
        "Reece",
        "Rory",
        "Samuel",
        "Toby",
        "Tommy",
        "Will",
        "Zach",
        "Caleb",
        "Dylan",
        "Elliot",
        "Felix",
        "Hugo",
        "Kian",
        "Myles",
        "Ollie",
        "Spencer",
        "Tyler",
        "Wesley",
      ],
      last: [
        "Ashby",
        "Baxter",
        "Bennett",
        "Blackwood",
        "Bradshaw",
        "Caldwell",
        "Chambers",
        "Clifford",
        "Dalton",
        "Dawson",
        "Fairbanks",
        "Fletcher",
        "Galloway",
        "Hartley",
        "Horton",
        "Kendrick",
        "Kingsley",
        "Latham",
        "Maddox",
        "Merrick",
        "Nash",
        "Oakley",
        "Parker",
        "Prentice",
        "Radcliffe",
        "Redfern",
        "Sanders",
        "Sawyer",
        "Sheridan",
        "Sinclair",
        "Thornton",
        "Tucker",
        "Underwood",
        "Vance",
        "Wade",
        "Whitaker",
        "Whitmore",
        "Winslow",
        "Woodrow",
        "Yates",
        "Ashton",
        "Corrigan",
        "Draper",
      ],
    },
    england: {
      first: [
        "Alfie",
        "Archie",
        "Callum",
        "Charlie",
        "Ethan",
        "Finley",
        "Freddie",
        "George",
        "Isaac",
        "Jamie",
        "Lewis",
        "Louie",
        "Max",
        "Oliver",
        "Oscar",
        "Reece",
        "Rory",
        "Samuel",
        "Toby",
        "Tommy",
        "Will",
        "Zach",
        "Caleb",
        "Dylan",
        "Elliot",
        "Hugo",
        "Kian",
        "Myles",
        "Ollie",
        "Spencer",
        "Tyler",
        "Wesley",
      ],
      last: [
        "Ashby",
        "Baxter",
        "Bennett",
        "Blackwood",
        "Bradshaw",
        "Caldwell",
        "Chambers",
        "Clifford",
        "Dalton",
        "Dawson",
        "Fairbanks",
        "Fletcher",
        "Galloway",
        "Hartley",
        "Horton",
        "Kendrick",
        "Kingsley",
        "Latham",
        "Maddox",
        "Merrick",
        "Nash",
        "Oakley",
        "Parker",
        "Prentice",
        "Radcliffe",
        "Redfern",
        "Sawyer",
        "Sheridan",
        "Sinclair",
        "Thornton",
        "Tucker",
        "Underwood",
        "Vance",
        "Wade",
        "Whitaker",
        "Whitmore",
        "Winslow",
        "Woodrow",
        "Yates",
        "Ashton",
        "Corrigan",
        "Draper",
      ],
    },
    spain: {
      first: [
        "Adrián",
        "Aitor",
        "Andrés",
        "Ángel",
        "Carlos",
        "Darío",
        "Diego",
        "Eduardo",
        "Enrique",
        "Fabio",
        "Gonzalo",
        "Hugo",
        "Iker",
        "Iván",
        "Javier",
        "Joaquín",
        "Jorge",
        "Lucas",
        "Marcos",
        "Martín",
        "Mateo",
        "Nicolás",
        "Óscar",
        "Pablo",
        "Raúl",
        "Rubén",
        "Sergio",
        "Tomás",
        "Unai",
        "Víctor",
      ],
      last: [
        "Acosta",
        "Aguilar",
        "Alarcón",
        "Alonso",
        "Aranda",
        "Arias",
        "Benítez",
        "Bermúdez",
        "Cabrera",
        "Campos",
        "Cardona",
        "Carrasco",
        "Castillo",
        "Cuesta",
        "Delgado",
        "Domínguez",
        "Duarte",
        "Esteban",
        "Fuentes",
        "Gallardo",
        "Garrido",
        "Guerrero",
        "Herrera",
        "Iglesias",
        "Lara",
        "León",
        "Lozano",
        "Marín",
        "Medina",
        "Mena",
        "Molina",
        "Montero",
        "Mora",
        "Navarro",
        "Núñez",
        "Ochoa",
        "Ortega",
        "Pardo",
        "Parra",
        "Pineda",
        "Quintana",
        "Ramírez",
        "Rivas",
        "Robles",
        "Rojas",
        "Rubio",
        "Salas",
        "Salgado",
        "Sanz",
        "Sosa",
        "Tapia",
        "Torres",
        "Valdés",
        "Vega",
        "Vera",
        "Vidal",
        "Villalba",
        "Zamora",
      ],
    },
    italy: {
      first: [
        "Alessio",
        "Andrea",
        "Carlo",
        "Davide",
        "Elia",
        "Enrico",
        "Fabio",
        "Federico",
        "Filippo",
        "Francesco",
        "Gabriele",
        "Giacomo",
        "Gianluca",
        "Giulio",
        "Leonardo",
        "Lorenzo",
        "Luca",
        "Marco",
        "Matteo",
        "Michele",
        "Nicolò",
        "Paolo",
        "Pietro",
        "Riccardo",
        "Roberto",
        "Samuele",
        "Simone",
        "Stefano",
        "Tommaso",
        "Vincenzo",
        "Vittorio",
      ],
      last: [
        "Amato",
        "Barbieri",
        "Basile",
        "Bellini",
        "Benedetti",
        "Bernardi",
        "Bianco",
        "Carbone",
        "Caruso",
        "Cattaneo",
        "Cesari",
        "Colombo",
        "Conti",
        "Coppola",
        "Corsi",
        "D'Angelo",
        "De Angelis",
        "De Luca",
        "De Santis",
        "Donati",
        "Esposito",
        "Fabbri",
        "Farina",
        "Ferrara",
        "Ferrari",
        "Ferri",
        "Fiore",
        "Fontana",
        "Galli",
        "Gallo",
        "Gentile",
        "Giordano",
        "Grassi",
        "Greco",
        "Guerra",
        "Leone",
        "Locatelli",
        "Lombardi",
        "Longo",
        "Luciani",
        "Mancini",
        "Marchetti",
        "Marino",
        "Martini",
        "Martinelli",
        "Mazza",
        "Messina",
        "Milani",
        "Monti",
        "Moretti",
        "Neri",
        "Orlando",
        "Pace",
        "Palmieri",
        "Parisi",
        "Pellegrini",
        "Piras",
        "Pisano",
        "Rizzo",
        "Romano",
        "Rossi",
        "Russo",
        "Sala",
        "Sanna",
        "Sartori",
        "Serra",
        "Silvestri",
        "Sorrentino",
        "Testa",
        "Valentini",
        "Vitale",
        "Volpe",
      ],
    },
    germany: {
      first: [
        "Anton",
        "Arne",
        "Benedikt",
        "Ben",
        "David",
        "Elias",
        "Emil",
        "Felix",
        "Finn",
        "Florian",
        "Franz",
        "Hannes",
        "Heinrich",
        "Jakob",
        "Jan",
        "Jonas",
        "Julian",
        "Jannik",
        "Karl",
        "Kilian",
        "Leon",
        "Lennard",
        "Lukas",
        "Malte",
        "Marco",
        "Markus",
        "Mathis",
        "Maximilian",
        "Nico",
        "Niklas",
        "Noah",
        "Ole",
        "Paul",
        "Philipp",
        "Raphael",
        "Simon",
        "Stefan",
        "Theo",
        "Tim",
        "Tobias",
        "Vincent",
        "Viktor",
      ],
      last: [
        "Achenbach",
        "Albrecht",
        "Arnold",
        "Bachmann",
        "Bauer",
        "Baumgartner",
        "Becker",
        "Berger",
        "Bergmann",
        "Binder",
        "Böhm",
        "Brandt",
        "Braun",
        "Brinkmann",
        "Brunner",
        "Burkhardt",
        "Dietrich",
        "Engel",
        "Epp",
        "Falk",
        "Fiedler",
        "Fischer",
        "Fleischer",
        "Frank",
        "Fuchs",
        "Gärtner",
        "Günther",
        "Haas",
        "Hahn",
        "Hartmann",
        "Heinen",
        "Heller",
        "Herrmann",
        "Hilbert",
        "Hoffmann",
        "Hofmann",
        "Horn",
        "Huber",
        "Jäger",
        "Kaiser",
        "Keller",
        "Kern",
        "Kirchner",
        "Klein",
        "Koch",
        "Köhler",
        "König",
        "Krause",
        "Kremer",
        "Krüger",
        "Kuhn",
        "Lang",
        "Lange",
        "Lehmann",
        "Lorenz",
        "Ludwig",
        "Maier",
        "Mertens",
        "Meyer",
        "Müller",
        "Neumann",
        "Obermaier",
        "Otto",
        "Pohl",
        "Rau",
        "Reuter",
        "Richter",
        "Riedel",
        "Ritter",
        "Sauer",
        "Schäfer",
        "Schindler",
        "Schmidt",
        "Schmitt",
        "Schneider",
        "Scholz",
        "Schröder",
        "Schwarz",
        "Seidel",
        "Seifert",
        "Sommer",
        "Stein",
        "Stolz",
        "Strauss",
        "Vogel",
        "Vogt",
        "Wagner",
        "Walter",
        "Weber",
        "Wegener",
        "Weiß",
        "Wendler",
        "Werner",
        "Wiese",
        "Winkler",
        "Winter",
        "Wolf",
        "Wolff",
        "Ziegler",
      ],
    },
    france: {
      first: [
        "Adrien",
        "Alban",
        "Alexis",
        "Amaury",
        "Arthur",
        "Axel",
        "Baptiste",
        "Bastien",
        "Benjamin",
        "Cédric",
        "Charles",
        "Clément",
        "Corentin",
        "Damien",
        "Dorian",
        "Enzo",
        "Émile",
        "Étienne",
        "Fabien",
        "Florent",
        "Gaël",
        "Gautier",
        "Hugo",
        "Ilan",
        "Jérémy",
        "Julien",
        "Léo",
        "Loïc",
        "Louis",
        "Lucas",
        "Maël",
        "Marc",
        "Mathis",
        "Maxime",
        "Mehdi",
        "Milo",
        "Nathan",
        "Noé",
        "Olivier",
        "Quentin",
        "Raphaël",
        "Rémi",
        "Romain",
        "Sacha",
        "Samuel",
        "Sébastien",
        "Simon",
        "Théo",
        "Thomas",
        "Valentin",
        "Victor",
        "Yann",
        "Yannick",
      ],
      last: [
        "Arnaud",
        "Aubry",
        "Barbeau",
        "Bardin",
        "Barre",
        "Barthe",
        "Baudry",
        "Beaumont",
        "Belanger",
        "Benard",
        "Bertin",
        "Bertrand",
        "Besson",
        "Blondeau",
        "Bonnet",
        "Boucher",
        "Boudet",
        "Boulanger",
        "Bourgeois",
        "Bourdon",
        "Boutin",
        "Brassard",
        "Breton",
        "Brunet",
        "Caron",
        "Carpentier",
        "Charbonneau",
        "Chartier",
        "Chevalier",
        "Colin",
        "Cordier",
        "Côté",
        "Coulon",
        "Courtin",
        "Couturier",
        "Dufour",
        "Dumont",
        "Dupont",
        "Duval",
        "Faure",
        "Ferrand",
        "Fontaine",
        "Fournier",
        "François",
        "Gagnon",
        "Gaillard",
        "Garnier",
        "Gérard",
        "Germain",
        "Girard",
        "Godard",
        "Gosselin",
        "Goulet",
        "Grégoire",
        "Guérin",
        "Guillot",
        "Hardy",
        "Hébert",
        "Hubert",
        "Joly",
        "Joubert",
        "Lacroix",
        "Lambert",
        "Landry",
        "Laporte",
        "Laurent",
        "Leblanc",
        "Leclerc",
        "Lefèvre",
        "Legrand",
        "Lemaire",
        "Lemoine",
        "Leroy",
        "Lévêque",
        "Lombard",
        "Maillard",
        "Marchand",
        "Masson",
        "Mathieu",
        "Mercier",
        "Michel",
        "Morin",
        "Moulin",
        "Noël",
        "Perrin",
        "Petit",
        "Pichon",
        "Pierre",
        "Poisson",
        "Renard",
        "Reynaud",
        "Rivière",
        "Roger",
        "Rousseau",
        "Roy",
        "Roux",
        "Royer",
        "Tessier",
        "Toussaint",
        "Vaillant",
        "Vincent",
      ],
    },
    china: {
      first: [
        "王",
        "李",
        "张",
        "刘",
        "陈",
        "杨",
        "黄",
        "赵",
        "周",
        "吴",
        "徐",
        "孙",
        "朱",
        "马",
        "胡",
        "郭",
        "林",
        "何",
        "高",
        "罗",
      ],
      last: [
        "子涵",
        "浩宇",
        "宇轩",
        "俊杰",
        "明哲",
        "博文",
        "天佑",
        "志远",
        "泽宇",
        "晨阳",
        "思远",
        "嘉豪",
        "一帆",
        "文轩",
        "瑞霖",
        "骏驰",
        "昊然",
        "启航",
        "景行",
        "峻熙",
      ],
    },
  };
  const CLUB_POOL = {
    eng_man_red: "england",
    eng_south_gulls: "england",
    esp_mad_white: "spain",
    ita_mil_inter: "italy",
    ger_dor_yellow: "germany",
    fra_par_crown: "france",
  };
  const LEAGUE_POOL = {
    英超: "england",
    英冠: "england",
    西甲: "spain",
    意甲: "italy",
    德甲: "germany",
    法甲: "france",
    葡超: "primeira",
    荷甲: "eredivisie",
    中超: "china",
  };
  function poolKeyForClub(s) {
    if (s && CLUB_POOL[s.clubId]) return CLUB_POOL[s.clubId];
    const lg =
      (s && s.league) ||
      (s && typeof CLUB_BY_ID !== "undefined" && CLUB_BY_ID[s.clubId]
        ? CLUB_BY_ID[s.clubId].league
        : "");
    return LEAGUE_POOL[lg] || "england";
  }
  const REGION_POOL = {
    south_america: "south_america",
    eredivisie: "eredivisie",
    primeira: "primeira",
    championship: "championship",
  };
  const REGION_CLUB = {
    south_america: "南美青训网络",
    eredivisie: "荷甲青训学院",
    primeira: "葡超青训学院",
    championship: "英冠青训学院",
  };
  const STAFF_TRAITS = {
    chief_scout: ["识才", "鉴潜"],
    cfo: ["谈判", "管理"],
    medical: ["理疗", "运动科学"],
    youth: ["育才", "鉴潜"],
    pr: ["激励", "管理"],
  };
  const STAFF_FLAVOR = {
    chief_scout: "常年在青训边缘市场寻宝的数据派球探，眼光独到。",
    cfo: "商业开发与财务纪律并重的新生代经营主管。",
    medical: "运动科学背景的康复专家，重视负荷管理与伤病预防。",
    youth: "长期深耕青训梯队的培养型主管，善于发掘高潜新人。",
    pr: "熟悉社媒节奏的公关操盘手，擅长与媒体建立长期互信。",
  };
  const COACH_HINTS = [
    "学院派少帅，重视控球与空间组织，愿意给年轻人机会。",
    "从青训体系成长起来的新生代教头，训练细致、沟通直接。",
    "擅长临场调整的少壮派教练，战术理念紧跟潮流。",
    "作风务实的新生代主帅，强调整体纪律与高强度跑动。",
  ];

  let realNameSet = null;
  function hashString(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rngFor(s, tag) {
    return mulberry32(
      hashString(String(s.newgenSeed) + "|" + tag + "|" + s.newgenSeq),
    );
  }
  function round1(v) {
    return Math.round(v * 10) / 10;
  }
  function clampInt(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }
  function randInt(r, lo, hi) {
    return lo + Math.floor(r() * (hi - lo + 1));
  }
  function pick(r, arr) {
    return arr[Math.floor(r() * arr.length)];
  }
  function pickWeighted(r, list) {
    const total = list.reduce((a, x) => a + x[1], 0);
    let roll = r() * total;
    for (const x of list) {
      roll -= x[1];
      if (roll < 0) return x[0];
    }
    return list[list.length - 1][0];
  }
  function shuffle(r, arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  function buildRealNames() {
    if (realNameSet) return realNameSet;
    const set = new Set();
    const add = (p) => {
      if (p && p.name) set.add(p.name);
    };
    if (typeof CLUBS_DB !== "undefined" && CLUBS_DB) {
      for (const c of CLUBS_DB.clubs || []) {
        (c.core_squad || []).forEach(add);
        (c.youth_candidates || []).forEach(add);
        Object.values(c.staff || {}).forEach(add);
        if (c.current_coach) add(c.current_coach);
      }
      for (const pool of Object.values(
        CLUBS_DB.prospect_pool as Record<string, { name: string }[]>,
      ))
        (pool || []).forEach(add);
      (CLUBS_DB.transfer_market_pool || []).forEach(add);
      (CLUBS_DB.veteran_free_agents || []).forEach(add);
      (CLUBS_DB.free_agent_coaches || []).forEach(add);
    }
    realNameSet = set;
    return set;
  }
  function makeName(s, r, poolKey) {
    const pool = NAMES[poolKey] || NAMES.england;
    const real = buildRealNames();
    const used = s.newgenNames || (s.newgenNames = []);
    let name = "";
    for (let tries = 0; tries < 40; tries++) {
      const first = pick(r, pool.first),
        last = pick(r, pool.last);
      name =
        poolKey === "china"
          ? first + last
          : tries < 12
            ? first + " " + last
            : first +
              " " +
              String.fromCharCode(65 + (tries % 26)) +
              ". " +
              last;
      if (!used.includes(name) && !real.has(name)) break;
    }
    if (used.includes(name)) name += " II";
    used.push(name);
    return name;
  }
  function potentialBand(s, r, actual, level) {
    const spread = level >= 3 ? 3 : level === 2 ? 7 : 11;
    const lo = clampInt(
      actual - randInt(r, Math.max(1, spread - 3), spread),
      1,
      99,
    );
    const hi = clampInt(
      actual + randInt(r, Math.max(1, spread - 2), spread),
      lo,
      99,
    );
    return { lo: lo, hi: hi };
  }
  function marketValue(age, ability, potential) {
    const raw =
      Math.pow(Math.max(0, ability - 60), 1.75) * 0.23 +
      Math.max(0, potential - ability) * 0.45 +
      4;
    const ageMul = age <= 21 ? 1.25 : age >= 31 ? 0.55 : age >= 29 ? 0.8 : 1;
    return round1(Math.max(1, raw * ageMul));
  }
  function roleFor(age, ability, potential) {
    if (age <= 21 && potential >= 82) return "未来之星";
    if (ability >= 80) return "绝对核心";
    if (ability >= 73) return "常规主力";
    if (ability >= 64) return "轮换奇兵";
    return "未来之星";
  }
  function rollTier(r, kind, s) {
    const band = talentBand(r, kind === "youth" ? facilityWeight(s) : 1);
    return { pa: band, ca: kind === "youth" ? [46, 63] : [50, 70] };
  }
  function makePlayer(
    s,
    kind: "youth" | "scout",
    regionId?: string,
  ): GeneratedPlayer {
    s.newgenSeq = (s.newgenSeq || 0) + 1;
    const id = "ng_p_" + s.newgenSeq;
    const r = rngFor(s, "player|" + id);
    const position = pickWeighted(r, POS_WEIGHTS);
    const tier = rollTier(r, kind, s);
    const potential = randInt(r, tier.pa[0], tier.pa[1]);
    const ability = Math.min(potential, randInt(r, tier.ca[0], tier.ca[1]));
    const age = kind === "youth" ? randInt(r, 15, 18) : randInt(r, 18, 23);
    const poolKey =
      kind === "youth"
        ? poolKeyForClub(s)
        : REGION_POOL[regionId] || "south_america";
    const name = makeName(s, r, poolKey);
    const allowed = TAGS_BY_POSITION[position];
    const tags = shuffle(r, allowed).slice(0, r() < 0.55 ? 2 : 3);
    if (
      s.coach &&
      allowed.includes(s.coach.tactic) &&
      r() < 0.55 &&
      !tags.includes(s.coach.tactic)
    )
      tags[tags.length - 1] = s.coach.tactic;
    const staffLevel =
      kind === "youth"
        ? (s.staff.youth && s.staff.youth.level) || 1
        : (s.staff.chief_scout && s.staff.chief_scout.level) || 1;
    const potentialRange = potentialBand(s, r, potential, staffLevel);
    // 公开可见的工资、角色、标签与身价只使用评估区间中值；隐藏的真实潜力仅用于成长。
    const visiblePotential = (potentialRange.lo + potentialRange.hi) / 2;
    const traits = [];
    if (visiblePotential >= 82 && age <= 21) traits.push("潜力新星");
    if (r() < 0.1) traits.push("易闹情绪");
    if (r() < 0.12) traits.push("领袖");
    let hiddenInjury = false;
    if (r() < 0.07) {
      traits.push("伤病隐患");
      hiddenInjury = true;
    }
    if (r() < 0.72) {
      const t = pick(r, TECH_TRAITS_BY_POSITION[position]);
      if (!traits.includes(t)) traits.push(t);
    }
    let wage;
    if (kind === "youth")
      wage = clampInt(
        round1(
          4 +
            Math.max(0, visiblePotential - 60) * 0.28 +
            Math.max(0, ability - 50) * 0.12 +
            r() * 4,
        ),
        4,
        30,
      );
    else
      wage = Math.min(
        180,
        Math.max(
          6,
          round1(
            7 +
              Math.max(0, ability - 55) * 0.65 +
              Math.max(0, visiblePotential - ability) * 0.35 +
              Math.max(0, age - 18) * 2.2 +
              r() * 8,
          ),
        ),
      );
    return {
      player_id: id,
      source_uid: id,
      sourceId: id,
      source_club_name:
        kind === "youth" ? "本队青训学院" : REGION_CLUB[regionId] || "青训网络",
      name: name,
      position: position,
      age: age,
      ability: ability,
      potential: potential,
      market_value_m: marketValue(age, ability, visiblePotential),
      wage_k: wage,
      contract_years: kind === "youth" ? 1 : randInt(r, 2, 4),
      role_promise: roleFor(age, ability, visiblePotential),
      tactic_tags: tags,
      traits: traits,
      hiddenInjury: hiddenInjury,
      hidden_injury_risk: hiddenInjury,
      injuryRevealed: false,
      injuredRounds: 0,
      potential_range: potentialRange,
      is_newgen: true,
    };
  }
  function makeYouthProspect(s) {
    const p = makePlayer(s, "youth");
    p.origin = "youth";
    p.signedSeason = s.season || 1;
    p.isProspect = true;
    p.contract_years = 1;
    p.role_promise = "未来之星";
    if (!p.traits.includes("自家青训"))
      p.traits = ["自家青训", "青训新星"].concat(p.traits);
    p.sellOnPercent = 0;
    p.releaseClause = false;
    p.bonusClause = false;
    p.bonusAmount = 0;
    return p;
  }
  function makeScoutProspect(s, regionId) {
    return makePlayer(s, "scout", regionId);
  }
  function makeStaffMarket(s) {
    const list = [];
    const roles =
      typeof STAFF_KEYS !== "undefined" ? STAFF_KEYS : Object.keys(STAFF_META);
    const currentUids = new Set(
      Object.values((s && s.staff) || {})
        .map((m: any) => (m && m.source_uid != null ? String(m.source_uid) : ""))
        .filter(Boolean),
    );
    const prevMarketIds = new Set(
      (Array.isArray(s && s.staffMarket) ? s.staffMarket : [])
        .map((m: any) => (m && m.id != null ? String(m.id) : ""))
        .filter(Boolean),
    );
    const realStaffPool =
      typeof CLUBS_DB !== "undefined" && CLUBS_DB && CLUBS_DB.staff_pool
        ? CLUBS_DB.staff_pool
        : {};
    for (const role of roles) {
      // 每个岗位优先从真实职员池抽取 1 位未在职且非上季出现的人选，再补随机新生代至 2 位。
      const baseCands = (realStaffPool[role] || []).filter(
        (c) => !currentUids.has(String(c.source_uid)),
      );
      const freshCands = baseCands.filter((c) => !prevMarketIds.has(String(c.id)));
      const realCands = freshCands.length ? freshCands : baseCands;
      let need = 2;
      if (realCands.length) {
        s.newgenSeq = (s.newgenSeq || 0) + 1;
        const rReal = rngFor(s, "staff-real|" + role + "|" + s.season);
        const picked = realCands[Math.floor(rReal() * realCands.length)];
        list.push({ ...picked });
        need -= 1;
      }
      for (let k = 0; k < need; k++) {
        s.newgenSeq = (s.newgenSeq || 0) + 1;
        const id = "ng_s_" + s.newgenSeq;
        const r = rngFor(s, "staff|" + id);
        const x = r();
        const level = x < 0.28 ? 1 : x < 0.78 ? 2 : 3;
        const lo = level === 3 ? 15 : level === 2 ? 10 : 6;
        const hi = level === 3 ? 19 : level === 2 ? 15 : 11;
        const labels = STAFF_TRAITS[role] || ["能力", "经验"];
        const trait = `${labels[0]} ${round1(lo + r() * (hi - lo))} · ${labels[1]} ${round1(lo + r() * (hi - lo))}`;
        const fee =
          level === 3
            ? round1(14 + r() * 14)
            : level === 2
              ? round1(6 + r() * 6)
              : round1(2 + r() * 2.5);
        list.push({
          id: id,
          source_uid: id,
          role: role,
          name: makeName(s, r, poolKeyForClub(s)),
          level: level,
          trait: trait,
          signing_fee_m: fee,
          flavor: STAFF_FLAVOR[role] || "履历扎实的制服组候选人。",
          is_newgen: true,
        });
      }
    }
    return list;
  }
  function makeCoachMarket(s) {
    const list = [];
    for (let k = 0; k < 2; k++) {
      s.newgenSeq = (s.newgenSeq || 0) + 1;
      const id = "ng_c_" + s.newgenSeq;
      const r = rngFor(s, "coach|" + id);
      const ability = clampInt(
        Math.round(68 + (r() + r() + r() - 1.5) * 8),
        63,
        88,
      );
      const wage = round1(
        Math.max(2, 2.2 + Math.max(0, ability - 62) * 0.16 + r() * 1.4),
      );
      const tactic = pick(r, TACTICS);
      const fPool =
        {
          三中卫翼卫: ["3-5-2", "3-4-3", "5-3-2"],
          高位逼抢: ["4-2-3-1", "4-3-3"],
          传控渗透: ["4-3-3", "4-2-3-1", "4-1-4-1"],
          快速防反: ["4-4-2", "4-1-4-1", "5-3-2"],
          边路传中: ["4-4-2", "4-3-3"],
        }[tactic] || ["4-3-3"];
      list.push({
        coach_id: id,
        source_uid: id,
        name: makeName(
          s,
          r,
          pick(r, [
            "spain",
            "italy",
            "germany",
            "france",
            "england",
            "south_america",
          ]),
        ),
        age: randInt(r, 34, 54),
        tactic,
        formation: pick(r, fPool),
        ability: ability,
        ambition: randInt(r, 55, 92),
        initial_power: randInt(r, 38, 58),
        kickback_risk: [0.05, 0.05, 0.1, 0.15, 0.2][Math.floor(r() * 5)],
        asking_wage_m_year: wage,
        release_clause_m: round1(
          Math.max(1, 1.5 + (ability - 62) * 0.28 + r() * 1.5),
        ),
        archetype_hint: pick(r, COACH_HINTS),
        is_newgen: true,
      });
    }
    return list;
  }
  function deriveSeed(s) {
    const raw =
      String((s && s.clubId) || "club") +
      "|" +
      String((s && s.season) || 1) +
      "|" +
      String((s && s.round) || 1) +
      "|" +
      JSON.stringify((s && s.schedule) || []);
    return hashString(raw) || 1;
  }
  function ensureState(s) {
    if (!s) return s;
    if (!Number.isFinite(s.newgenSeed) || !s.newgenSeed)
      s.newgenSeed = deriveSeed(s);
    if (!Number.isFinite(s.newgenSeq)) s.newgenSeq = 0;
    if (!Array.isArray(s.newgenNames)) s.newgenNames = [];
    if (!Array.isArray(s.staffMarket)) s.staffMarket = makeStaffMarket(s);
    if (!Array.isArray(s.newgenCoaches)) s.newgenCoaches = makeCoachMarket(s);
    return s;
  }
  function initNewGame(s) {
    s.newgenSeed = Math.floor(rng() * 4294967296) || 1;
    s.newgenSeq = 0;
    s.newgenNames = [];
    s.staffMarket = [];
    s.newgenCoaches = [];
    s.staffMarket = makeStaffMarket(s);
    s.newgenCoaches = makeCoachMarket(s);
    return s;
  }
  function refreshMarkets(s) {
    s.staffMarket = makeStaffMarket(s);
    s.newgenCoaches = makeCoachMarket(s);
    return s;
  }
  return {
    ensureState,
    stream: (key: string) => mulberry32(hashString(key)),
    initNewGame,
    refreshMarkets,
    makeYouthProspect,
    makeScoutProspect,
    makeStaffMarket,
    makeCoachMarket,
  };
})();
