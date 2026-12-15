// Paper Studio — CBSE / NCERT syllabus catalogue, Nursery to Grade 12, session 2026-27.
// Format:
//   == Grade name
//   ## Subject | kind | source note | status (toc = textbook table of contents, outline = topic outline)
//   Chapter title @concept,concept !generator,generator : topic; topic
// Chapters list the NCERT textbook currently prescribed for the grade (new NCF-SE 2023 books:
// Grades 1–8; rationalised books: Grades 9–12). Where a subject has no single board textbook
// (pre-primary, Hindi grammar units, Computer) the list is a topic outline the school can edit.
export default String.raw`
== Nursery
## English | lang | NCF for the Foundational Stage 2022 — early literacy outline | outline
Listening and speaking @kg.family,kg.body : rhymes; naming things; greetings
Letter recognition A–Z !letter_next,letter_case,first_letter : capital letters; small letters
Letter sounds (phonics) !first_letter,missing_letter : beginning sounds; picture-letter match
Pre-writing patterns !letter_case : standing and sleeping lines; curves
## Mathematics | math | NCF for the Foundational Stage 2022 — early numeracy outline | outline
Pre-number concepts !more_less : big and small; more and less; tall and short
Numbers 1–10 !count,before_after,missing_seq : counting objects; number names
Shapes around us !shape_name : circle; square; triangle
Colours and patterns @kg.colours : primary colours; colour patterns
## EVS | evs | NCF for the Foundational Stage 2022 — the world around me | outline
My body @kg.body : body parts; sense organs
My family @kg.family : family members
Animals @kg.animals : pets; farm animals; animal sounds
Fruits and vegetables @kg.fruits_veg : fruits; vegetables
Good habits @kg.habits : cleanliness; manners

== LKG
## English | lang | NCF for the Foundational Stage 2022 — early literacy outline | outline
Alphabet A–Z !letter_next,letter_case,missing_letter : capital and small letters; alphabetical order
Phonics and beginning sounds !first_letter : letter sounds; picture words
Three-letter words !missing_letter,rhyming : CVC words; rhyming words
Opposites and naming words !opposites : opposites; naming words
## Mathematics | math | NCF for the Foundational Stage 2022 — early numeracy outline | outline
Numbers 1–20 !count,before_after,missing_seq : counting; number names; before and after
Comparing numbers !more_less,compare_sign : more and less; bigger and smaller
Addition with pictures !add_pictures : adding objects
Shapes !shape_name,shape_sides : 2D shapes
## EVS | evs | NCF for the Foundational Stage 2022 — the world around me | outline
My body and senses @kg.body : body parts; sense organs
Animals and their young ones @kg.animals : homes; young ones; sounds
Food we eat @kg.fruits_veg : fruits; vegetables; healthy food
Transport @kg.transport : land; water; air
People who help us @kg.helpers : community helpers
Seasons @kg.seasons : summer; winter; rainy season
Colours around us @kg.colours : colours

== UKG
## English | lang | NCF for the Foundational Stage 2022 — early literacy outline | outline
Vowels and consonants !letter_next,missing_letter,first_letter : vowels; consonants
Words and rhymes !rhyming,missing_letter : word families; rhyming words
Articles a and an !articles : a; an
One and many !plurals : singular; plural
Opposites !opposites : opposite words
Simple sentences !jumbled,find_noun : making sentences; naming words
## Mathematics | math | NCF for the Foundational Stage 2022 — early numeracy outline | outline
Numbers 1–50 !before_after,missing_seq,count : counting; before, after, between
Comparing numbers !compare_sign,more_less : greater and smaller
Addition !add_pictures,add : adding within 10
Subtraction !sub : taking away within 10
Shapes and patterns !shape_name,shape_sides : shapes; patterns
Time and money !clock_read,money : o'clock; coins
## EVS | evs | NCF for the Foundational Stage 2022 — the world around me | outline
My body and good habits @kg.body,kg.habits : body parts; healthy habits
Animals @kg.animals : wild and domestic animals; young ones
Plants around us @evs.plants_parts : parts of a plant
Transport @kg.transport : means of transport
Community helpers @kg.helpers : helpers and their work
Seasons and weather @kg.seasons : seasons
My family @kg.family : family members
## Hindi | lang | वर्णमाला और प्रारंभिक भाषा — विद्यालय की रूपरेखा | outline
स्वर !hi_svar : अ से औ
व्यंजन !hi_varna : क से ज्ञ

== Grade 1
## English | lang | NCERT Mridang — Class 1 (NCF-SE 2023) · grammar and writing outline | outline
Letters and sounds !letter_next,first_letter,missing_letter : alphabet; phonics
Naming words !find_noun,plurals : nouns; one and many
Action words !find_verb : verbs
Describing words and opposites !opposites,find_adj : adjectives; opposites
Rhyming words !rhyming : word families
Articles a, an !articles : a; an
Making sentences !jumbled,punctuation : word order; capital letter and full stop
## Mathematics | math | NCERT Joyful Mathematics — Class 1 | toc
Finding the Furry Cat! !more_less : pre-number concepts; position
What is Long? What is Round? !shape_name : shapes and objects
Mango Treat !count,before_after : numbers 1 to 9
Making 10 !add,missing_seq : number 10
How Many? !count,compare_sign : counting and comparing
Vegetable Farm !add,add_pictures : addition up to 20
Lina's Family !sub : subtraction
Fun with Numbers !before_after,missing_seq,place_value : numbers 10 to 99
Utsav !shape_name,missing_seq : shapes and patterns
How Do I Spend My Day? !clock_read : time
How Many Times? !word_add_sub : repeated addition
How Much Can We Spend? !money : money
So Many Toys !bar_graph_read : data handling
## EVS | evs | General awareness — school outline (EVS is integrated into languages and maths in Grades 1–2) | outline
My body @evs.body,kg.body : body parts; sense organs
My family @evs.family,kg.family : family
Food @evs.food,kg.fruits_veg : healthy food
Animals around us @evs.animals,kg.animals : animals
Plants around us @evs.plants_parts : parts of a plant
Water @evs.water : uses of water
## Hindi | lang | NCERT Sarangi — कक्षा 1 · व्याकरण रूपरेखा | outline
वर्णमाला !hi_varna,hi_svar : स्वर; व्यंजन
संज्ञा !hi_sangya : नाम वाले शब्द
विलोम शब्द !hi_vilom : उल्टे अर्थ वाले शब्द
वचन !hi_vachan : एक और अनेक

== Grade 2
## English | lang | NCERT Mridang — Class 2 (NCF-SE 2023) · grammar and writing outline | outline
Nouns !find_noun,plurals,gender : naming words; one and many; gender
Verbs !find_verb,past_tense : action words
Adjectives !find_adj,opposites : describing words
Articles !articles : a, an, the
Pronouns !pronouns : he, she, it, they
Prepositions !prepositions : in, on, under
Sentences !jumbled,punctuation : word order; punctuation
Reading comprehension @eng.passage_tiger : unseen passage
## Mathematics | math | NCERT Joyful Mathematics — Class 2 | toc
A Day at the Beach !count,place_value : counting in groups
Shapes Around Us !shape_name,shape_sides : 3D and 2D shapes
Fun with Numbers !place_value,expanded,compare_sign : numbers up to 100
Shadow Story !shape_name : shapes and shadows
Playing with Lines !shape_sides : straight and curved lines
Decoration for Festival !missing_seq : patterns
Rani's Gift !measure_convert : measurement of length
Grouping and Sharing !mult,divide : multiplication and division readiness
Which Season is it? !add,sub : addition and subtraction
Fun at the Fair !money,word_add_sub : money
Data Handling !bar_graph_read : pictographs
## EVS | evs | General awareness — school outline (EVS is integrated into languages and maths in Grades 1–2) | outline
Plants around us @evs.plants_parts,evs.plant_types : parts of a plant; types of plants
Animals @evs.animals : wild and domestic animals
Food and health @evs.food : healthy food
Water @evs.water : sources of water
Houses @evs.houses : kinds of houses
Transport @kg.transport : means of transport
Our helpers @kg.helpers : community helpers
## Hindi | lang | NCERT Sarangi — कक्षा 2 · व्याकरण रूपरेखा | outline
वर्णमाला !hi_varna,hi_svar : स्वर; व्यंजन
संज्ञा !hi_sangya : संज्ञा शब्द
क्रिया !hi_kriya : काम वाले शब्द
विलोम शब्द !hi_vilom : विलोम
वचन और लिंग !hi_vachan,hi_ling : एकवचन, बहुवचन; पुल्लिंग, स्त्रीलिंग

== Grade 3
## English | lang | NCERT Santoor — Class 3 (NCF-SE 2023) · grammar and writing outline | outline
Nouns and pronouns !find_noun,pronouns,collective : nouns; pronouns
Verbs and tenses !find_verb,past_tense : verbs; simple past
Adjectives !find_adj,degrees : describing words; degrees
Articles and prepositions !articles,prepositions : a, an, the; prepositions
Synonyms and opposites !synonyms,opposites : word meanings
Reading comprehension @eng.passage_tiger,eng.passage_water : unseen passages
Writing @eng.writing : paragraph; message
## Mathematics | math | NCERT Maths Mela — Class 3 | toc
What's in a Name? !count,missing_seq : counting and tallying
Toy Joy !shape_name,shape_sides : shapes
Double Century !place_value,expanded : numbers up to 200
Vacation with My Nani Maa !add,sub : addition and subtraction
Fun with Shapes !shape_name,shape_sides : 2D shapes
House of Hundreds – I !place_value,compare_sign : numbers up to 1000
Raksha Bandhan !mult,mult_table : multiplication
Fair Share !fraction_shaded,divide : fractions; sharing
House of Hundreds – II !add,sub,word_add_sub : 3-digit addition and subtraction
Fun at Class Party! !shape_name : patterns
Filling and Lifting !measure_convert : capacity and weight
Give and Take !word_add_sub : addition and subtraction stories
Time Goes On !clock_read : time; calendar
The Surajkund Fair !money,bar_graph_read : money; data
## EVS | evs | NCERT Our Wondrous World — Class 3 · theme outline | outline
Family and friends @evs.family : families; friends
Plants and animals around us @evs.plants_parts,evs.plant_types,evs.animals : plants; animals
Food we eat @evs.food : food sources; healthy food
Water — a precious resource @evs.water : sources; saving water
Our body @evs.body : body parts; health
Houses and shelter @evs.houses : kinds of houses
Earth and sky @evs.earth_sky : sun, moon and stars
## Hindi | lang | NCERT Veena — कक्षा 3 · व्याकरण रूपरेखा | outline
संज्ञा !hi_sangya : संज्ञा
क्रिया !hi_kriya : क्रिया
विलोम शब्द !hi_vilom : विलोम
पर्यायवाची शब्द !hi_paryay : पर्यायवाची
वचन और लिंग !hi_vachan,hi_ling : वचन; लिंग
## Computer | cs | School computer curriculum — topic outline | outline
Computer — a machine @cs.basics : parts of a computer; uses
Input and output devices @cs.basics : keyboard; mouse; monitor

== Grade 4
## English | lang | NCERT Santoor — Class 4 · grammar and writing outline | outline
Nouns and gender !find_noun,gender,collective : kinds of nouns; gender
Pronouns !pronouns : personal pronouns
Verbs and tenses !find_verb,past_tense,tenses : tenses
Adjectives and degrees !find_adj,degrees : comparison
Prepositions and conjunctions !prepositions,conjunctions : joining words
Vocabulary !synonyms,opposites,homophones : word meanings
Reading comprehension @eng.passage_water,eng.passage_kalam : unseen passages
Writing @eng.writing : letter; paragraph; story
## Mathematics | math | NCERT Maths Mela — Class 4 · chapter outline | outline
Numbers up to 10 000 !place_value,expanded,compare_sign,roman : place value; comparison; Roman numerals
Addition and subtraction !add,sub,word_add_sub : 4-digit addition and subtraction
Multiplication !mult,mult_table,word_mult_div : multiplication
Division !divide,word_mult_div : division
Fractions !fraction_shaded : fractions
Shapes and patterns !shape_name,shape_sides : shapes; patterns
Measurement !measure_convert : length; weight; capacity
Time !clock_read : time; calendar
Money !money : money
Perimeter and area !perimeter_rect,area_grid : perimeter; area
Data handling !bar_graph_read : bar graphs
## EVS | evs | NCERT Our Wondrous World — Class 4 · theme outline | outline
Plants @evs.plants_parts,evs.plant_types : plants and their parts
Animals @evs.animals,evs.insects : animals; insects
Food and health @evs.food,evs.body : food; health
Water @evs.water : water cycle; saving water
Air @evs.air : air around us
Houses @evs.houses : shelter
Our earth @evs.earth_sky,evs.soil : earth; soil
Maps and directions @evs.maps : directions; maps
## Hindi | lang | NCERT Veena — कक्षा 4 · व्याकरण रूपरेखा | outline
संज्ञा और सर्वनाम !hi_sangya : संज्ञा
क्रिया !hi_kriya : क्रिया
विलोम और पर्यायवाची !hi_vilom,hi_paryay : शब्द-भंडार
वचन और लिंग !hi_vachan,hi_ling : वचन; लिंग
## Computer | cs | School computer curriculum — topic outline | outline
Parts of a computer @cs.basics : hardware; software
Using the keyboard and mouse @cs.basics : keys; mouse actions
Storage and memory @cs.basics : memory; storage devices

== Grade 5
## English | lang | NCERT Santoor — Class 5 · grammar and writing outline | outline
Nouns and pronouns !find_noun,pronouns,collective,gender : nouns; pronouns
Verbs and tenses !tenses,past_tense,sva : tenses; subject-verb agreement
Adjectives and adverbs !find_adj,degrees : adjectives; degrees
Prepositions and conjunctions !prepositions,conjunctions : prepositions; conjunctions
Vocabulary !synonyms,opposites,homophones,one_word : synonyms; antonyms; one-word substitution
Punctuation !punctuation : capital letters; commas; question marks
Reading comprehension @eng.passage_kalam,eng.passage_water,eng.passage_tiger : unseen passages
Writing @eng.writing : letter; notice; story
## Mathematics | math | NCERT Maths Mela — Class 5 · chapter outline | outline
Large numbers !place_value,expanded,compare_sign,roman : numbers up to lakhs
Operations on numbers !add,sub,mult,divide : four operations
Factors and multiples !factors,hcf_lcm,even_odd : factors; multiples
Fractions !fraction_shaded,fraction_ops : equivalent fractions; addition
Decimals !decimals : tenths and hundredths
Measurement !measure_convert : length; mass; capacity
Perimeter and area !perimeter_rect,area_rect,area_grid : perimeter; area
Volume !volume_cuboid : cubes and cuboids
Angles and shapes !angles_pair,shape_sides : angles; shapes
Time and money !clock_read,money : time; money
Data handling !bar_graph_read,mean_median : bar graphs; pictographs
## EVS | evs | NCERT Our Wondrous World — Class 5 · theme outline | outline
Plants and seeds @evs.plants_parts,evs.plant_types : seed dispersal; plants
Animals and insects @evs.animals,evs.insects : animal life; insects
Our body @evs.body : organs; senses
Food and nutrition @evs.food : nutrients
Water and the water cycle @evs.water : water cycle
Air and weather @evs.air : air; weather
Matter @evs.matter : solids, liquids and gases
Force and simple machines @evs.force : push and pull; magnets
Light and shadows @evs.light : shadows
Waste and environment @evs.waste : reduce, reuse, recycle
Our planet @evs.earth_sky,evs.maps : earth; maps
## Hindi | lang | NCERT Veena — कक्षा 5 · व्याकरण रूपरेखा | outline
संज्ञा और क्रिया !hi_sangya,hi_kriya : संज्ञा; क्रिया
शब्द-भंडार !hi_vilom,hi_paryay : विलोम; पर्यायवाची
वचन और लिंग !hi_vachan,hi_ling : वचन; लिंग
## Computer | cs | School computer curriculum — topic outline | outline
Computer fundamentals @cs.basics : hardware; software; operating system
Word processing @cs.basics : typing; formatting
Internet and safety @cs.basics : internet; cyber safety

== Grade 6
## English | lang | NCERT Poorvi — Class 6 | toc
Fables and Folk Tales @eng.passage_tiger !synonyms,opposites : A Bottle of Dew; The Raven and the Fox; Rama to the Rescue
Friendship !find_noun,pronouns : The Unlikely Best Friends; A Friend's Prayer; The Chair
Nurturing Nature @eng.passage_water !find_adj,degrees : Neem Baba; What a Bird Thought; Spices Heal Us
Sports and Wellness @eng.passage_kalam !tenses,sva : Change of Heart; The Winner; Yoga — A Way of Life
Culture and Tradition !prepositions,conjunctions : Hamara Bharat — Incredible India!; The Kites; Ila Sachani; National War Memorial
Grammar !tenses,sva,articles,prepositions,conjunctions,punctuation : tenses; agreement; articles; prepositions
Writing @eng.writing : letter; notice; paragraph; story
## Mathematics | math | NCERT Ganita Prakash — Class 6 | toc
Patterns in Mathematics !missing_seq : number patterns; shape patterns
Lines and Angles !angles_pair : lines; angles; measuring angles
Number Play !compare_sign,place_value : numbers; supercells; digits
Data Handling and Presentation !bar_graph_read,mean_median : pictographs; bar graphs
Prime Time !factors,hcf_lcm : primes; factors; divisibility
Perimeter and Area !perimeter_rect,area_rect : perimeter; area
Fractions !fraction_ops,fraction_shaded : equivalent fractions; operations
Playing with Constructions !angles_pair : circles; squares and rectangles
Symmetry !shape_sides : line symmetry; rotational symmetry
The Other Side of Zero !integers : integers on the number line
## Science | sci | NCERT Curiosity — Class 6 | toc
The Wonderful World of Science @sci.method : scientific method
Diversity in the Living World @sci.diversity,evs.plant_types : grouping plants and animals; adaptations
Mindful Eating: A Path to a Healthy Body @sci.nutrition : nutrients; balanced diet; food tests
Exploring Magnets @sci.magnets : magnetic materials; poles; compass
Measurement of Length and Motion @sci.measure !measure_convert : units; types of motion
Materials Around Us @sci.materials : properties of materials
Temperature and its Measurement @sci.temperature : thermometers; Celsius scale
A Journey through States of Water @sci.water_states : evaporation; condensation; water cycle
Methods of Separation in Everyday Life @sci.separation : handpicking; filtration; evaporation
Living Creatures: Exploring their Characteristics @sci.living : characteristics of living things; germination
Nature's Treasures @sci.resources : natural resources; renewable and non-renewable
Beyond Earth @sci.space : stars; constellations; solar system
## Social Science | sst | NCERT Exploring Society: India and Beyond — Class 6 | toc
Locating Places on the Earth @geo.globe : maps; latitudes and longitudes
Oceans and Continents @geo.globe : continents; oceans
Landforms and Life @geo.landforms : mountains; plateaus; plains
Timeline and Sources of History @hist.sources : timeline; sources
India, That Is Bharat @hist.ancient : names of India
The Beginnings of Indian Civilisation @hist.harappa : Harappan cities
India's Cultural Roots @hist.ancient : Vedas; Buddhism; Jainism
Unity in Diversity, or 'Many in the One' @civ.democracy : diversity in India
Family and Community @civ.democracy : family; community
Grassroots Democracy — Governance @civ.democracy : levels of government
Grassroots Democracy — Local Government in Rural Areas @civ.democracy : panchayati raj
Grassroots Democracy — Local Government in Urban Areas @civ.democracy : municipal bodies
The Value of Work @eco.basic : economic and non-economic activities
Economic Activities Around Us @eco.basic : primary, secondary and tertiary
## Hindi | lang | NCERT Malhar — कक्षा 6 · व्याकरण रूपरेखा | outline
संज्ञा, सर्वनाम, क्रिया !hi_sangya,hi_kriya : शब्द भेद
शब्द-भंडार !hi_vilom,hi_paryay : विलोम; पर्यायवाची
वचन और लिंग !hi_vachan,hi_ling : वचन; लिंग
## Computer | cs | School computer curriculum — topic outline | outline
Computer system @cs.basics : hardware; software; memory
Algorithms and flowcharts @cs.basics : algorithm; flowchart
Internet and cyber safety @cs.basics : browsing; safety

== Grade 7
## English | lang | NCERT Poorvi — Class 7 · grammar and writing outline | outline
Reading comprehension @eng.passage_kalam,eng.passage_water : unseen passages
Grammar — tenses and agreement !tenses,sva : tenses; subject-verb agreement
Grammar — voice and speech !voice,speech : active and passive; reported speech
Vocabulary !synonyms,opposites,one_word,homophones : word power
Writing @eng.writing : letter; notice; diary; story
## Mathematics | math | NCERT Ganita Prakash — Class 7 | toc
Large Numbers Around Us !place_value,compare_sign : lakhs and crores; estimation
Arithmetic Expressions !algebra_eval,integers : expressions; brackets
A Peek Beyond the Point !decimals : decimals
Expressions using Letter-Numbers !algebra_eval,linear_eq : algebraic expressions
Parallel and Intersecting Lines !angles_pair : transversals; angles
Number Play !factors,even_odd : number puzzles; parity
A Tale of Three Intersecting Lines !triangle_angle : triangles; angle sum
Working with Fractions !fraction_ops : multiplication and division of fractions
Geometric Twins !triangle_angle : congruence
Operations with Integers !integers : integers
Finding Common Ground !hcf_lcm : HCF and LCM
Another Peek Beyond the Point !decimals,percent : decimals; percentages
Connecting the Dots !mean_median,bar_graph_read : data; averages
Finding the Unknown !linear_eq : simple equations
## Science | sci | NCERT Curiosity — Class 7 | toc
The Ever-Evolving World of Science @sci.method : science and scientists
Exploring Substances: Acidic, Basic, and Neutral @sci.acids_basic : indicators; neutralisation
Electricity: Circuits and their Components @sci.circuits : circuits; conductors
The World of Metals and Non-metals @sci.metals : properties of metals and non-metals
Changes Around Us: Physical and Chemical @sci.changes : physical and chemical changes; rusting
Adolescence: A Stage of Growth and Change @sci.adolescence : puberty; health
Heat Transfer in Nature @sci.heat : conduction; convection; radiation
Measurement of Time and Motion @sci.motion_time !speed : time; speed
Life Processes in Animals @sci.animal_life : digestion; respiration
Life Processes in Plants @sci.plant_life : photosynthesis; transport
Light: Shadows and Reflections @sci.light_basic : reflection; images
Earth, Moon, and the Sun @sci.earth_moon : eclipses; phases
## Social Science | sst | NCERT Exploring Society: India and Beyond — Class 7 | toc
Geographical Diversity of India @geo.india : physical features of India
Understanding the Weather @geo.atmosphere : weather elements
Climates of India @geo.atmosphere,geo.india : climate; monsoon
New Beginnings: Cities and States @hist.ancient : mahajanapadas
The Rise of Empires @hist.ancient : Mauryas; Magadha
The Age of Reorganisation @hist.ancient : post-Mauryan kingdoms
The Gupta Era: An Age of Tireless Creativity @hist.ancient : Guptas; science and art
How the Land Becomes Sacred @hist.ancient : sacred geography
From the Rulers to the Ruled: Types of Governments @civ.democracy : forms of government
The Constitution of India — An Introduction @civ.democracy : the Constitution
From Barter to Money @eco.basic : barter; money
Understanding Markets @eco.basic : markets
## Hindi | lang | NCERT Malhar — कक्षा 7 · व्याकरण रूपरेखा | outline
शब्द भेद !hi_sangya,hi_kriya : संज्ञा; क्रिया
शब्द-भंडार !hi_vilom,hi_paryay : विलोम; पर्यायवाची
वचन और लिंग !hi_vachan,hi_ling : वचन; लिंग
## Computer | cs | School computer curriculum — topic outline | outline
Spreadsheets @cs.basics : formulas; charts
Programming basics @cs.basics : algorithms; block coding
Networking and safety @cs.basics : internet; cyber safety

== Grade 8
## English | lang | NCERT Poorvi — Class 8 · grammar and writing outline | outline
Reading comprehension @eng.passage_kalam,eng.passage_water,eng.passage_tiger : unseen passages
Grammar !tenses,sva,voice,speech,conjunctions : tenses; voice; reported speech
Vocabulary !synonyms,opposites,one_word,homophones : word power
Writing @eng.writing : letter; article; notice; diary
## Mathematics | math | NCERT Ganita Prakash — Class 8 | toc
A Square and A Cube !squares_roots : squares; cubes; roots
Power Play !exponents : exponents
A Story of Numbers !place_value,roman : number systems
Quadrilaterals !angles_pair,triangle_angle : properties of quadrilaterals
Number Play !factors,hcf_lcm : divisibility
We Distribute, Yet Things Multiply !identity,algebra_eval : distributive property; identities
Proportional Reasoning !ratio,percent : ratio; proportion
Comparing Quantities !percent,profit_loss,simple_interest,compound_interest : percentage; interest
Algebraic Equations !linear_eq : linear equations
Mensuration !area_rect,volume_cuboid,volume_cylinder : area; volume
Data and Probability !mean_median,probability,bar_graph_read : data; chance
## Science | sci | NCERT Curiosity — Class 8 | toc
Exploring the Investigative World of Science @sci.method : investigation
The Invisible Living World: Beyond Our Naked Eye @sci.microbes : microorganisms
Health: The Ultimate Treasure @sci.health : health; diseases
Electricity: Magnetic and Heating Effects @sci.elec_effects : electromagnets; heating effect
Exploring Forces @sci.force8 !force : contact and non-contact forces; friction
Pressure, Winds, Storms, and Cyclones @sci.pressure_wind !pressure : pressure; cyclones
Particulate Nature of Matter @sci.particles : particles; diffusion
Nature of Matter: Elements, Compounds, and Mixtures @sci.elements : elements; compounds; mixtures
The Amazing World of Solutes, Solvents, and Solutions @sci.solutions : solutions; solubility
Light: Mirrors and Lenses @sci.mirrors : mirrors; lenses
Keeping Time with the Skies @sci.sky_time : calendar; moon
How Nature Works in Harmony @sci.ecosystem : food chains; ecosystem
Our Home: Earth, a Unique Life Sustaining Planet @sci.earth_unique : atmosphere; biosphere
## Social Science | sst | NCERT Exploring Society: India and Beyond — Class 8 | toc
Natural Resources and Their Use @geo.resources : resources; conservation
Reshaping India's Political Map @hist.medieval : Delhi Sultanate; Mughals
The Rise of the Marathas @hist.medieval : Shivaji; Maratha expansion
The Colonial Era in India @hist.colonial : East India Company; British rule
Universal Franchise and India's Electoral System @civ.democracy : elections
The Parliamentary System: Legislature and Executive @civ.democracy : Parliament; executive
Factors of Production @eco.basic : land; labour; capital; entrepreneurship
## Hindi | lang | NCERT Malhar — कक्षा 8 · व्याकरण रूपरेखा | outline
शब्द भेद !hi_sangya,hi_kriya : संज्ञा; क्रिया
शब्द-भंडार !hi_vilom,hi_paryay : विलोम; पर्यायवाची
वचन और लिंग !hi_vachan,hi_ling : वचन; लिंग
## Computer | cs | School computer curriculum — topic outline | outline
Introduction to Python @cs.basics : print; input; variables
Databases and spreadsheets @cs.basics : tables; formulas
Cyber ethics @cs.basics : safety; ethics

== Grade 9
## English | lang | NCERT Beehive & Moments — Class 9 | toc
The Fun They Had @eng9.fun_they_had : prose
The Sound of Music @eng9.sound_of_music : prose
The Little Girl @eng9.little_girl : prose
A Truly Beautiful Mind @eng9.beautiful_mind : prose
The Snake and the Mirror @eng9.snake_mirror : prose
My Childhood @eng9.my_childhood : prose
Reach for the Top : prose
Kathmandu @eng9.kathmandu : prose
If I Were You : play
Poems — The Road Not Taken; Wind; Rain on the Roof; The Lake Isle of Innisfree @eng9.poems : poetry
Reading — unseen passages @eng.passage_kalam,eng.passage_water,eng.passage_tiger : discursive and case-based passages
Grammar !tenses,sva,voice,speech,prepositions,conjunctions : tenses; modals; voice; reported speech
Writing @eng.writing : descriptive paragraph; story; diary; letter
## Mathematics | math | NCERT Mathematics — Class 9 | toc
Number Systems !real_numbers,exponents,squares_roots : rational and irrational numbers; laws of exponents
Polynomials !polynomial_zero,identity : zeroes; factorisation; identities
Coordinate Geometry !coordinates : Cartesian plane
Linear Equations in Two Variables !linear_eq,algebra_eval : solutions; graphs
Introduction to Euclid's Geometry : axioms; postulates
Lines and Angles !angles_pair : pairs of angles; parallel lines
Triangles !triangle_angle : congruence; inequalities
Quadrilaterals !angles_pair : parallelograms; mid-point theorem
Circles !circle_measure : chords; angles subtended
Heron's Formula !herons : area of triangles
Surface Areas and Volumes !surface_volume,volume_cylinder : cones; spheres
Statistics !mean_median,bar_graph_read : bar graphs; histograms
## Science | sci | NCERT Science — Class 9 | toc
Matter in Our Surroundings @sci9.matter !density : states of matter; evaporation
Is Matter Around Us Pure? @sci9.mixtures : mixtures; solutions; colloids
Atoms and Molecules @sci9.atoms !moles,molar_mass : laws of chemical combination; mole concept
Structure of the Atom @sci9.atom_structure : atomic models; valency; isotopes
The Fundamental Unit of Life @sci9.cell : cell organelles
Tissues @sci9.tissues : plant and animal tissues
Motion @sci9.motion !speed,kinematics : speed; velocity; equations of motion
Force and Laws of Motion @sci9.force !force : Newton's laws; momentum
Gravitation @sci9.gravitation !pressure : universal law; buoyancy
Work and Energy @sci9.work !work_power,energy : work; energy; power
Sound @sci9.sound !wave : waves; echo
Improvement in Food Resources @sci9.food : crops; animal husbandry
## Social Science | sst | NCERT India and the Contemporary World I, Contemporary India I, Democratic Politics I, Economics — Class 9 | toc
The French Revolution @hist.world : causes; outcomes
Socialism in Europe and the Russian Revolution @hist.world : Russian Revolution
Nazism and the Rise of Hitler @hist.world : Weimar Republic; Nazism
India — Size and Location @geo.india,geo.globe : location
Physical Features of India @geo.india,geo.landforms : Himalayas; plains; plateau
Drainage @geo.india : rivers
Climate @geo.atmosphere,geo.india : monsoon
Natural Vegetation and Wildlife @geo.atmosphere : forests; wildlife
Population @geo.population : population growth; distribution
What is Democracy? Why Democracy? @civ.democracy : democracy
Constitutional Design @civ.democracy : making of the Constitution
Electoral Politics @civ.democracy : elections
Working of Institutions @civ.democracy : Parliament; executive; judiciary
Democratic Rights @civ.democracy : rights
The Story of Village Palampur @eco.basic : farming; factors of production
People as Resource @eco.basic : human capital
Poverty as a Challenge @eco.basic : poverty
Food Security in India @eco.basic : food security
## Hindi | lang | CBSE Hindi Course A/B — कक्षा 9 · व्याकरण रूपरेखा | outline
शब्द-भंडार !hi_vilom,hi_paryay : विलोम; पर्यायवाची
व्याकरण !hi_sangya,hi_kriya,hi_vachan,hi_ling : शब्द भेद; वचन; लिंग
## Computer | cs | CBSE Information Technology (402) — topic outline | outline
Communication skills and ICT @cs.basics : ICT basics
Electronic spreadsheet @cs.basics : formulas; charts
Digital documentation @cs.basics : word processing
Cyber safety @cs.basics : safety; ethics

== Grade 10
## English | lang | NCERT First Flight & Footprints without Feet — Class 10 | toc
A Letter to God @eng10.letter_to_god : prose
Nelson Mandela: Long Walk to Freedom @eng10.mandela : prose
Two Stories about Flying @eng10.flying : prose
From the Diary of Anne Frank @eng10.anne_frank : prose
Glimpses of India @eng10.glimpses : prose
Mijbil the Otter @eng10.mijbil : prose
Madam Rides the Bus @eng10.madam_bus : prose
The Sermon at Benares @eng10.sermon : prose
The Proposal @eng10.proposal : play
Poems — Dust of Snow; Fire and Ice; A Tiger in the Zoo; The Ball Poem; Amanda!; The Trees; Fog @eng10.poems : poetry
Reading — unseen passages @eng.passage_kalam,eng.passage_water : discursive and case-based passages
Grammar !tenses,sva,voice,speech,conjunctions,prepositions : tenses; modals; reported speech; determiners
Writing @eng.writing : formal letter; analytical paragraph
## Mathematics | math | NCERT Mathematics — Class 10 | toc
Real Numbers !real_numbers,hcf_lcm : fundamental theorem of arithmetic; irrational numbers
Polynomials !polynomial_zero : zeroes and coefficients
Pair of Linear Equations in Two Variables !linear_pair : substitution; elimination
Quadratic Equations !quadratic_roots : factorisation; quadratic formula; nature of roots
Arithmetic Progressions !ap_nth : nth term; sum of n terms
Triangles !pythagoras,triangle_angle : similarity; BPT
Coordinate Geometry !distance,section_mid : distance formula; section formula
Introduction to Trigonometry !trig_values,trig_expr : ratios; identities
Some Applications of Trigonometry !heights : heights and distances
Circles !pythagoras : tangents
Areas Related to Circles !circle_measure : sectors; segments
Surface Areas and Volumes !surface_volume,volume_cylinder : combination of solids
Statistics !mean_median : mean; median; mode of grouped data
Probability !probability : classical probability
## Science | sci | NCERT Science — Class 10 | toc
Chemical Reactions and Equations @sci10.reactions : types of reactions; balancing
Acids, Bases and Salts @sci10.acids !ph : pH; salts
Metals and Non-metals @sci10.metals : reactivity; ionic compounds; corrosion
Carbon and its Compounds @sci10.carbon : covalent bonding; functional groups
Life Processes @sci10.life : nutrition; respiration; transportation; excretion
Control and Coordination @sci10.control : nervous system; hormones
How do Organisms Reproduce? @sci10.reproduction : asexual and sexual reproduction
Heredity @sci10.heredity : Mendel's experiments; sex determination
Light — Reflection and Refraction @sci10.light !lens_mirror : mirrors; lenses
The Human Eye and the Colourful World @sci10.eye : defects of vision; dispersion
Electricity @sci10.electricity !ohm,resistors,elec_power : Ohm's law; resistance; power
Magnetic Effects of Electric Current @sci10.magnetic : field lines; motor
Our Environment @sci10.environment : ecosystem; ozone
## Social Science | sst | NCERT India and the Contemporary World II, Contemporary India II, Democratic Politics II, Understanding Economic Development — Class 10 | toc
The Rise of Nationalism in Europe @hist.world : nationalism in Europe
Nationalism in India @hist.colonial : non-cooperation; civil disobedience
The Making of a Global World @hist.world,eco.basic : globalisation
The Age of Industrialisation @hist.world : industrialisation
Print Culture and the Modern World @hist.world : print
Resources and Development @geo.resources : resources; soils
Forest and Wildlife Resources @geo.resources : conservation
Water Resources @geo.resources : dams; rainwater harvesting
Agriculture @geo.resources : crops; types of farming
Minerals and Energy Resources @geo.resources : minerals; energy
Manufacturing Industries @geo.resources : industries
Lifelines of National Economy @geo.resources : transport; communication
Power Sharing @civ.democracy : power sharing
Federalism @civ.democracy : federalism
Gender, Religion and Caste @civ.democracy : social divisions
Political Parties @civ.democracy : parties
Outcomes of Democracy @civ.democracy : outcomes
Development @eco.basic : development; HDI
Sectors of the Indian Economy @eco.basic : sectors
Money and Credit @eco.basic : banks; credit
Globalisation and the Indian Economy @eco.basic : MNCs; globalisation
Consumer Rights @eco.basic : consumer rights
## Hindi | lang | CBSE Hindi Course A/B — कक्षा 10 · व्याकरण रूपरेखा | outline
शब्द-भंडार !hi_vilom,hi_paryay : विलोम; पर्यायवाची
व्याकरण !hi_sangya,hi_kriya,hi_vachan,hi_ling : शब्द भेद
## Computer | cs | CBSE Information Technology (402) — topic outline | outline
Digital documentation (advanced) @cs.basics : styles; mail merge
Electronic spreadsheet (advanced) @cs.basics : functions; data analysis
Database management @cs.basics : tables; queries
Web applications and security @cs.basics : safety

== Grade 11
## English | lang | NCERT Hornbill & Snapshots — Class 11 | toc
The Portrait of a Lady @eng11.hornbill : prose
We're Not Afraid to Die… if We Can All Be Together @eng11.hornbill : prose
Discovering Tut: the Saga Continues @eng11.hornbill : prose
The Ailing Planet: the Green Movement's Role @eng11.hornbill : prose
The Adventure @eng11.hornbill : prose
Silk Road @eng11.hornbill : prose
Poems — A Photograph; The Laburnum Top; The Voice of the Rain; Childhood; Father to Son @eng11.poems : poetry
Reading — unseen passages @eng.passage_kalam,eng.passage_water : comprehension; note making
Grammar and writing @eng.writing !voice,speech,tenses : notice; poster; speech; debate
## Physics | sci | NCERT Physics Part I & II — Class 11 | toc
Units and Measurements @phy11.units : SI units; errors; dimensions
Motion in a Straight Line @phy11.motion !kinematics,speed : kinematics
Motion in a Plane @phy11.motion : vectors; projectile
Laws of Motion @phy11.laws !force : Newton's laws; friction
Work, Energy and Power @phy11.wep !work_power,energy : work-energy theorem
System of Particles and Rotational Motion @phy11.rotation : torque; moment of inertia
Gravitation @phy11.rotation : Kepler's laws; escape velocity
Mechanical Properties of Solids @phy11.matter : stress; strain
Mechanical Properties of Fluids @phy11.matter !pressure : pressure; viscosity
Thermal Properties of Matter @phy11.matter !heat : expansion; calorimetry
Thermodynamics @phy11.matter : laws of thermodynamics
Kinetic Theory @phy11.matter : kinetic theory of gases
Oscillations @phy11.oscillations : SHM
Waves @phy11.oscillations !wave : wave motion
## Chemistry | sci | NCERT Chemistry Part I & II — Class 11 | toc
Some Basic Concepts of Chemistry @chem11.basic !moles,molar_mass : mole concept; stoichiometry
Structure of Atom @chem11.atom : quantum numbers
Classification of Elements and Periodicity in Properties @chem11.atom : periodic trends
Chemical Bonding and Molecular Structure @chem11.bonding : VSEPR; hybridisation
Thermodynamics @chem11.thermo_eq : enthalpy; entropy
Equilibrium @chem11.thermo_eq !ph : equilibrium; pH
Redox Reactions @chem11.thermo_eq : oxidation number
Organic Chemistry — Some Basic Principles and Techniques @chem11.organic : IUPAC; isomerism
Hydrocarbons @chem11.organic : alkanes; alkenes; alkynes; aromatic
## Biology | sci | NCERT Biology — Class 11 | toc
The Living World @bio11.diversity : taxonomy
Biological Classification @bio11.diversity : five kingdoms
Plant Kingdom @bio11.diversity : algae to angiosperms
Animal Kingdom @bio11.diversity : phyla
Morphology of Flowering Plants @bio11.structure : root; stem; leaf; flower
Anatomy of Flowering Plants @bio11.structure : tissues
Structural Organisation in Animals @bio11.structure : frog
Cell: The Unit of Life @bio11.cell,sci9.cell : cell organelles
Biomolecules @bio11.cell : enzymes
Cell Cycle and Cell Division @bio11.cell : mitosis; meiosis
Photosynthesis in Higher Plants @bio11.plant_phys : light reaction; Calvin cycle
Respiration in Plants @bio11.plant_phys : glycolysis; Krebs cycle
Plant Growth and Development @bio11.plant_phys : plant hormones
Breathing and Exchange of Gases @bio11.human_phys : respiration
Body Fluids and Circulation @bio11.human_phys : blood; heart
Excretory Products and their Elimination @bio11.human_phys : nephron
Locomotion and Movement @bio11.human_phys : muscles
Neural Control and Coordination @bio11.human_phys,sci10.control : neurons; brain
Chemical Coordination and Integration @bio11.human_phys : hormones
## Mathematics | math | NCERT Mathematics — Class 11 | toc
Sets !sets : sets; Venn diagrams
Relations and Functions !sets : relations; functions
Trigonometric Functions !trig_values,trig_expr : radian measure; identities
Complex Numbers and Quadratic Equations !complex_mod,quadratic_roots : complex numbers
Linear Inequalities !linear_eq : inequalities
Permutations and Combinations !perm_comb : counting principle
Binomial Theorem !perm_comb : expansions
Sequences and Series !ap_nth,gp : AP; GP
Straight Lines !slope,distance : slope; equations of lines
Conic Sections !distance : circle; parabola; ellipse; hyperbola
Introduction to Three Dimensional Geometry !distance : coordinates in space
Limits and Derivatives !limit,derivative : limits; derivatives
Statistics !mean_median : dispersion
Probability !probability : events; axiomatic probability
## Accountancy | com | NCERT Financial Accounting — Class 11 | toc
Introduction to Accounting @com.accounts !acc_equation : meaning; objectives
Theory Base of Accounting @com.accounts !acc_equation : concepts; principles
Recording of Transactions — I and II @com.accounts !acc_equation : journal; ledger
Bank Reconciliation Statement @com.accounts : BRS
Trial Balance and Rectification of Errors @com.accounts : trial balance
Depreciation, Provisions and Reserves @com.accounts !depreciation_slm,depreciation_wdv : depreciation
Financial Statements — I and II @com.accounts !acc_equation,depreciation_slm : trading and P&L account; balance sheet
## Business Studies | com | NCERT Business Studies — Class 11 | toc
Business, Trade and Commerce @com.business : nature of business
Forms of Business Organisation @com.business : sole proprietorship; partnership; company
Public, Private and Global Enterprises @com.business : PSUs; MNCs
Business Services @com.business : banking; insurance
Emerging Modes of Business @com.business : e-business
Social Responsibility of Business and Business Ethics @com.business : CSR
Sources of Business Finance @com.business : owners' and borrowed funds
Small Business and Entrepreneurship @com.business : MSMEs
Internal Trade @com.business : retail
International Business @com.business : exports; imports
## Economics | com | NCERT Statistics for Economics & Indian Economic Development — Class 11 | toc
Introduction to Statistics @com.economics11 !mean_median : data collection
Measures of Central Tendency @com.economics11 !mean_median : mean; median; mode
Correlation and Index Numbers @com.economics11 : correlation
Indian Economy on the Eve of Independence @eco.basic : colonial economy
Liberalisation, Privatisation and Globalisation @eco.basic : reforms of 1991
Human Capital Formation and Employment @eco.basic : human capital
## Computer Science | cs | CBSE Computer Science (083) — Class 11 | toc
Computer Systems and Organisation @cs.basics : hardware; number systems
Introduction to Python @cs.basics : tokens; data types; operators
Flow of Control @cs.basics : conditional statements; loops
Strings, Lists, Tuples and Dictionaries @cs.basics : data structures
Society, Law and Ethics @cs.basics : cyber safety; IPR

== Grade 12
## English | lang | NCERT Flamingo & Vistas — Class 12 | toc
The Last Lesson @eng12.flamingo : prose
Lost Spring @eng12.flamingo : prose
Deep Water @eng12.flamingo : prose
The Rattrap @eng12.flamingo : prose
Indigo @eng12.flamingo : prose
Poets and Pancakes @eng12.flamingo : prose
The Interview @eng12.flamingo : prose
Going Places @eng12.flamingo : prose
Poems — My Mother at Sixty-six; Keeping Quiet; A Thing of Beauty; A Roadside Stand; Aunt Jennifer's Tigers @eng12.poems : poetry
Reading — unseen passages @eng.passage_kalam,eng.passage_water : comprehension; note making
Writing @eng.writing : notice; invitation; letter; article; report
## Physics | sci | NCERT Physics Part I & II — Class 12 | toc
Electric Charges and Fields @phy12.electrostatics : Coulomb's law; Gauss's law
Electrostatic Potential and Capacitance @phy12.electrostatics : potential; capacitors
Current Electricity @phy12.current !ohm,resistors,elec_power : Ohm's law; Kirchhoff's laws
Moving Charges and Magnetism @phy12.magnetism : Biot–Savart law; Ampere's law
Magnetism and Matter @phy12.magnetism : magnetic properties
Electromagnetic Induction @phy12.magnetism : Faraday's law; Lenz's law
Alternating Current @phy12.magnetism : AC circuits; transformer
Electromagnetic Waves @phy12.optics : EM spectrum
Ray Optics and Optical Instruments @phy12.optics !lens_mirror : refraction; lenses; instruments
Wave Optics @phy12.optics : interference; diffraction
Dual Nature of Radiation and Matter @phy12.modern : photoelectric effect
Atoms @phy12.modern : Bohr model
Nuclei @phy12.modern : binding energy; fission
Semiconductor Electronics @phy12.modern : diodes
## Chemistry | sci | NCERT Chemistry Part I & II — Class 12 | toc
Solutions @chem12.solutions : concentration; colligative properties
Electrochemistry @chem12.solutions : cells; Nernst equation
Chemical Kinetics @chem12.kinetics : rate; order; half-life
The d- and f-Block Elements @chem12.inorganic : transition elements
Coordination Compounds @chem12.inorganic : ligands; nomenclature
Haloalkanes and Haloarenes @chem12.organic : SN1; SN2
Alcohols, Phenols and Ethers @chem12.organic : preparation; properties
Aldehydes, Ketones and Carboxylic Acids @chem12.organic : reactions
Amines @chem12.organic : basicity
Biomolecules @chem12.organic : carbohydrates; proteins; nucleic acids
## Biology | sci | NCERT Biology — Class 12 | toc
Sexual Reproduction in Flowering Plants @bio12.reproduction : pollination; double fertilisation
Human Reproduction @bio12.reproduction : gametogenesis
Reproductive Health @bio12.reproduction : contraception
Principles of Inheritance and Variation @bio12.genetics,sci10.heredity : Mendelian genetics
Molecular Basis of Inheritance @bio12.genetics : DNA; replication; transcription
Evolution @bio12.genetics : natural selection
Human Health and Disease @bio12.health : immunity; diseases
Microbes in Human Welfare @bio12.health : microbes in industry
Biotechnology: Principles and Processes @bio12.biotech : rDNA technology
Biotechnology and its Applications @bio12.biotech : GM crops
Organisms and Populations @bio12.ecology : population interactions
Ecosystem @bio12.ecology : productivity; pyramids
Biodiversity and Conservation @bio12.ecology : conservation
## Mathematics | math | NCERT Mathematics Part I & II — Class 12 | toc
Relations and Functions !sets : types of relations and functions
Inverse Trigonometric Functions !trig_values : principal values
Matrices !matrix_det : operations on matrices
Determinants !matrix_det : determinants; area of triangle
Continuity and Differentiability !derivative,limit : continuity; derivatives
Application of Derivatives !derivative : rate of change; maxima and minima
Integrals !integral : integration methods
Application of Integrals !integral : area under curves
Differential Equations !derivative : order and degree; solutions
Vector Algebra !distance : vectors
Three Dimensional Geometry !distance : lines in space
Linear Programming !linear_eq : graphical method
Probability !probability : conditional probability; Bayes' theorem
## Accountancy | com | NCERT Accountancy Part I & II — Class 12 | toc
Accounting for Partnership Firms — Fundamentals @com.accounts !interest_capital,profit_share : partnership deed; profit sharing
Change in Profit-Sharing Ratio @com.accounts !goodwill_avg,profit_share : goodwill; sacrificing ratio
Admission of a Partner @com.accounts !goodwill_avg,profit_share : goodwill; revaluation
Retirement and Death of a Partner @com.accounts !goodwill_avg,profit_share : settlement
Dissolution of Partnership Firm @com.accounts !profit_share : realisation account
Accounting for Share Capital @com.accounts : issue of shares
Issue and Redemption of Debentures @com.accounts : debentures
Financial Statements of a Company @com.accounts : balance sheet
Analysis of Financial Statements and Ratios @com.accounts : ratio analysis
Cash Flow Statement @com.accounts : operating, investing, financing
## Business Studies | com | NCERT Business Studies Part I & II — Class 12 | toc
Nature and Significance of Management @com.business : management
Principles of Management @com.business : Fayol; Taylor
Business Environment @com.business : environment
Planning @com.business : planning process
Organising @com.business : structure; delegation
Staffing @com.business : recruitment; training
Directing @com.business : motivation; leadership
Controlling @com.business : control process
Financial Management @com.business : financial decisions
Financial Markets @com.business : SEBI; stock exchange
Marketing @com.business : marketing mix
Consumer Protection @com.business : Consumer Protection Act
## Economics | com | NCERT Introductory Microeconomics & Macroeconomics — Class 12 | toc
Introduction to Microeconomics @com.economics11 : central problems
Theory of Consumer Behaviour @com.economics11 : utility; demand
Production and Costs @com.economics11 : production function; costs
The Theory of the Firm under Perfect Competition @com.economics11 : supply
Market Equilibrium @com.economics11 : equilibrium
National Income Accounting @com.economics11 : GDP; national income
Money and Banking @com.economics11,eco.basic : money; RBI
Determination of Income and Employment @com.economics11 : aggregate demand
Government Budget and the Economy @com.economics11 : budget
Open Economy Macroeconomics @com.economics11 : exchange rate; BoP
## Computer Science | cs | CBSE Computer Science (083) — Class 12 | toc
Python Revision Tour @cs.basics : Python basics
Functions @cs.basics : user-defined functions
File Handling @cs.basics : text, binary and CSV files
Data Structures — Stack @cs.basics : stack operations
Computer Networks @cs.basics : network types; protocols
Database Concepts and SQL @cs.basics : SQL queries
Interface of Python with SQL @cs.basics : connectivity
`;
