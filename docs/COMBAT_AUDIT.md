# Combat audit

Written by `src/domain/combat/combatAudit.test.ts` from `src/data/authored/combatAudit.json` (revision 2026-11-10) and the route data. Do not edit by hand: change the ledger or the route and run `UPDATE_FIXTURES=1 npx vitest run tests/combatAudit.test.ts`.

Every stage of the route where the player fights or can be attacked, checked against the route text, the quest stage lines (Quest Helper), the OSRS Wiki infoboxes in combatFoes.json and the danger zones. The rule for a fight the quest cannot go on without: its food is a required item (readiness and the game check it before leaving), the app estimates it with the player's kit where it has the opponent's numbers, and an unread kit or bag is reported as not checked, never as ready.

151 stages: 123 retained, 27 revised, 0 with a branch, 1 deferred.

| Step | Kind | Mandatory | Opponents | Method | Estimate | Food in the item list | Decision |
|---|---|---|---|---|---|---|---|
| S1-06 The Restless Ghost | avoid | no | Skeleton (13) | run | - | - | Retain |
| S1-07 Misthalin Mystery | not-combat | yes | - | none | - | - | Retain |
| S1-14 Mudfoot's Big Adventure | quest-fight | yes | Outlaw (Ranger) (6), Outlaw (Mage) (6), Outlaw (Warrior) (8) | other | Outlaw (Ranger), Outlaw (Mage), Outlaw (Warrior) | Trout 3 | Retain |
| S2-03 Witch's Potion | incidental | yes | Rat (1), Giant rat (3) | melee | - | - | Retain |
| S2-07 The Knight's Sword | avoid | yes | Ice giant (53), Ice warrior (57) | run | - | Trout 10 | Deferred |
| S2-08 Vampyre Slayer | quest-fight | yes | Count Draynor (34) | melee | Count Draynor | Trout 10 | Revised |
| S2-09 Pirate's Treasure | incidental | yes | Gardener (4) | melee | Gardener | - | Retain |
| S2-10 Prince Ali Rescue | avoid | yes | Jail guard (26) | run | - | - | Revised |
| S2-11 Ernest the Chicken | incidental | yes | Skeleton (22) | melee | Skeleton | - | Retain |
| S3-02 Black Knights' Fortress | avoid | yes | Black Knight (33) | run | - | Trout 5 | Revised |
| S3-03 Demon Slayer | quest-fight | yes | Delrith (27), Dark wizard (20) | melee | Delrith | Trout 5 | Revised |
| S3-04 Below Ice Mountain | quest-fight | yes | Ancient Guardian (25) | melee | Ancient Guardian | Trout 10 | Revised |
| S3-05 Shield of Arrav | incidental | yes | Jonny the Beard (2), Weaponsmaster (23) | melee | - | - | Retain |
| S4-01 The Corsair Curse | quest-fight | yes | Ithoi the Navigator (35) | melee | Ithoi the Navigator | Salmon 10 | Revised |
| S4-02 The Ides of Milk | quest-fight | yes | Brutus (30) | melee | Brutus | Trout 5 | Revised |
| S5-03 Map piece 1: Melzar's Maze | quest-fight | yes | Melzar the Mad (43), Lesser demon (82) | melee | Melzar the Mad, Lesser demon | Salmon 10 | Revised |
| S5-08 The battle with the dragon Elvarg | quest-fight | yes | Elvarg (83) | melee | Elvarg | Lobster 20+ | Revised |
| S7-01 Waterfall Quest | avoid | yes | Fire giant (86), Moss Guardian (84) | run | - | - | Revised |
| S7-02 Fight Arena | quest-fight | yes | Khazard Ogre (63), Khazard Scorpion (44), Bouncer (137) | safespot | Khazard Ogre, Khazard Scorpion, Bouncer | Lobster 10 | Revised |
| S7-03 Tree Gnome Village | quest-fight | yes | Khazard warlord (112) | safespot | Khazard warlord | Lobster 10 | Revised |
| S7-05 The Grand Tree | quest-fight | yes | Black demon (The Grand Tree) (172) | safespot | Black demon (The Grand Tree) | Lobster 10 | Revised |
| S7-07 Witch's House | quest-fight | yes | Witch's experiment (53) | melee | Witch's experiment | Trout 5 | Revised |
| S7-11 Monk's Friend | avoid | yes | Thief (14), Thief (26) | run | - | - | Revised |
| S7-14 Jungle Potion | incidental | yes | Jogre (53), Harpie Bug Swarm (46) | melee | Jogre, Harpie Bug Swarm | Trout 5 | Revised |
| S7-16 Observatory Quest | incidental | yes | Goblin guard (42) | melee | Goblin guard | Trout 5 | Revised |
| S7-17 Merlin's Crystal | quest-fight | yes | Sir Mordred (39) | melee | Sir Mordred | Trout 5 | Revised |
| S7-19 Holy Grail | quest-fight | yes | Black Knight Titan (120) | melee | Black Knight Titan | Lobster 10 | Revised |
| S8-01 Priest in Peril | quest-fight | yes | Temple Guardian (30), Monk of Zamorak (30) | melee | Temple Guardian | Trout 5 | Revised |
| S8-02 Nature Spirit | quest-fight | yes | Ghast (30) | melee | Ghast | Lobster 15 | Revised |
| S8-07 Creature of Fenkenstrain | quest-fight | yes | Experiment (51) | melee | Experiment | Lobster 5 | Revised |
| S8-08 Shades of Mort'ton | quest-fight | yes | Loar Shade (40) | melee | Loar Shade | Lobster 10 | Revised |
| S8-09 In Search of the Myreque | quest-fight | yes | Skeleton Hellhound (97) | melee | Skeleton Hellhound | Lobster 10 | Revised |
| S9-01 Lost City | quest-fight | yes | Zombie (25), Tree spirit (Lost City) (101) | safespot | Tree spirit (Lost City) | - | Revised |
| S9-02 Fairytale I - Growing Pains | quest-fight | yes | Tanglefoot (111) | other | Tanglefoot | Lobster 10 | Revised |
| S9-04 Monkey Madness I | quest-fight | yes | Jungle Demon (195), Monkey zombie, Gorilla | safespot | Jungle Demon | - | Revised |
| S9-06 Clock Tower | avoid | yes | Ogre (53) | run | Ogre | - | Retain |
| S9-08 Death Plateau | not-combat | yes | - | none | - | Trout 10 | Retain |
| S9-09 The Depths of Despair | quest-fight | yes | Sand Snake (36) | melee | Sand Snake | Trout 3 | Retain |
| S9-11 Elemental Workshop I | quest-fight | yes | Earth elemental (35) | melee | Earth elemental | Trout 3 | Retain |
| S9-12 Big Chompy Bird Hunting | quest-fight | yes | Chompy bird (6), Wolf (64), Ogre (53) | other | Wolf, Ogre | Trout 5 | Retain |
| S9-17 The Tourist Trap | quest-fight | yes | Mercenary Captain (47) | melee | Mercenary Captain | Trout 5 | Retain |
| S9-19 Tale of the Righteous | quest-fight | yes | Corrupt Lizardman (46) | melee | Corrupt Lizardman | Trout 5 | Retain |
| S9-20 The Lost Tribe | not-combat | no | - | none | - | - | Retain |
| S9-21 Mountain Daughter | quest-fight | yes | The Kendal (70) | melee | The Kendal | Lobster 10 | Retain |
| S9-22 Getting Ahead | quest-fight | yes | Headless Beast (82) | melee | Headless Beast | Lobster 10 | Retain |
| S9-24 Scorpion Catcher | quest-fight | yes | Jailer (47), Black demon (172), Poison spider (64) | melee | Jailer | Lobster 10 | Retain |
| S9-25 Icthlarin's Little Helper | quest-fight | yes | Possessed Priest (91), Apparition (81) | melee | Possessed Priest, Apparition | Lobster 10 | Retain |
| S9-27 Hazeel Cult | quest-fight | yes | Alomone (13) | melee | Alomone | Trout 5 | Retain |
| S9-28 Troll Stronghold | quest-fight | yes | Dad (101), Troll General (113) | safespot | Dad, Troll General | - | Retain |
| S9-30 Eadgar's Ruse | not-combat | no | - | none | - | - | Retain |
| S9-33 Ghosts Ahoy | quest-fight | yes | Giant lobster (Ghosts Ahoy) (32) | melee | Giant lobster (Ghosts Ahoy) | Trout 5 | Retain |
| S9-38 Death to the Dorgeshuun | quest-fight | yes | H.A.M. Guard (22), Sigmund (50) | melee | Sigmund, H.A.M. Guard | Trout 5 | Retain |
| S9-39 Watchtower | quest-fight | yes | Gorad (68), Blue dragon (111) | melee | Gorad | Trout 5 | Retain |
| S9-41 Elemental Workshop II | quest-fight | yes | Earth elemental (35) | melee | Earth elemental | Trout 3 | Retain |
| S9-42 The Feud | quest-fight | yes | Tough Guy (75), Bandit champion (70) | melee | Bandit champion, Tough Guy | Trout 10 | Retain |
| S9-43 The Eyes of Glouphrie | quest-fight | yes | Evil creature (1) | melee | Evil creature | Trout 2 | Retain |
| S9-44 Shilo Village | quest-fight | yes | Nazastarool (91), Nazastarool (68), Nazastarool (93), Undead one (73) | safespot | Nazastarool | Trout 10 | Retain |
| S9-45 Biohazard | quest-fight | yes | Mourner (boss) (13) | melee | Mourner (boss) | Trout 2 | Retain |
| S9-46 Haunted Mine | quest-fight | yes | Treus Dayth (95) | melee | Treus Dayth | Lobster 15 | Retain |
| S9-48 Tower of Life | not-combat | no | - | none | - | - | Retain |
| S9-49 The Ribbiting Tale of a Lily Pad Labour Dispute | incidental | yes | Cuthbert, Lord of Dread (1) | melee | Cuthbert, Lord of Dread | - | Retain |
| S9-50 Death on the Isle | incidental | yes | - | melee | - | - | Retain |
| S9-53 What Lies Below | quest-fight | yes | Outlaw (32), King Roald (47) | melee | Outlaw, King Roald | Trout 2 | Retain |
| S9-54 Scrambled! | quest-fight | yes | Large chicken (16), Black jaguar (Scrambled!) (88), Red dragon (Scrambled!) (106) | safespot | Large chicken, Black jaguar (Scrambled!), Red dragon (Scrambled!) | Trout 3 | Retain |
| S9-55 The Fremennik Trials | quest-fight | yes | Draugen (69), Lanzig (48) | melee | Draugen, Lanzig | Lobster 20 | Retain |
| S9-56 Olaf's Quest | quest-fight | yes | Skeleton fremennik (40), Ulfric (100) | safespot | Skeleton fremennik, Ulfric | Trout 3 | Retain |
| S9-57 In Aid of the Myreque | quest-fight | yes | Gadderanks (35), Vampyre Juvinate (50) | melee | Gadderanks, Vampyre Juvinate | Salmon 15 | Retain |
| S9-59 Recipe for Disaster/Freeing the Mountain Dwarf | quest-fight | no | Icefiend (13) | melee | Icefiend | Trout 2 | Retain |
| S9-60 Recipe for Disaster/Freeing Pirate Pete | quest-fight | yes | Mudskipper (31), Crab (23) | melee | Mudskipper, Crab | Trout 5 | Retain |
| S9-61 Recipe for Disaster/Freeing Skrach Uglogwee | incidental | yes | - | other | - | - | Retain |
| S9-62 A Porcine of Interest | quest-fight | yes | Sourhog (37) | melee | Sourhog | Trout 4 | Retain |
| S9-63 Tai Bwo Wannai Trio | incidental | yes | - | other | - | - | Retain |
| S9-64 Shadow of the Storm | quest-fight | yes | Agrith Naar (100) | melee | Agrith Naar | Lobster 10 | Retain |
| S9-65 Troll Romance | quest-fight | yes | Arrg (113) | safespot | Arrg | Lobster 6 | Retain |
| S9-66 Underground Pass | quest-fight | yes | Sir Jerro (62), Sir Carl (62), Sir Harry (62), Doomion (91), Holthion (91), Othainian (91), Kalrag (89), Disciple of Iban (13) | melee | Sir Jerro, Sir Carl, Sir Harry, Doomion, Holthion, Othainian, Kalrag, Disciple of Iban | Lobster 20 | Retain |
| S9-68 Regicide | quest-fight | yes | Tyras guard (110) | safespot | Tyras guard | Lobster 10 | Retain |
| S9-69 Roving Elves | quest-fight | yes | Moss Guardian (84) | melee | Moss Guardian | Lobster 12 | Retain |
| S9-70 Recruitment Drive | quest-fight | yes | Sir Leye (20) | melee | Sir Leye | - | Retain |
| S9-71 Wanted! | quest-fight | yes | Black Knight (Wanted!) (32) | melee | Black Knight (Wanted!) | Lobster 4 | Retain |
| S9-75 The Ascent of Arceuus | quest-fight | yes | Tormented Soul (16), Trapped Soul (30) | melee | Tormented Soul, Trapped Soul | Lobster 3 | Retain |
| S9-77 Contact! | quest-fight | yes | Giant Scarab (191) | melee | Giant Scarab | Lobster 15 | Retain |
| S9-79 Heroes' Quest | quest-fight | yes | Ice Queen (111), Jailer (47), Entrana firebird (2) | melee | Ice Queen, Entrana firebird, Jailer | Lobster 10 | Retain |
| S9-81 Lunar Diplomacy | quest-fight | yes | Suqah (111), Me (79) | melee | Suqah, Me | Lobster 15 | Retain |
| S9-82 Temple of Ikov | quest-fight | yes | Fire Warrior of Lesarkus (84), Lucien (14) | other | Fire Warrior of Lesarkus, Lucien | Lobster 10 | Retain |
| S9-83 Zogre Flesh Eaters | quest-fight | yes | Slash Bash (111) | other | Slash Bash | Lobster 10 | Retain |
| S9-84 Family Crest | quest-fight | yes | Chronozon (170) | safespot | Chronozon | Lobster 5 | Retain |
| S9-85 One Small Favour | quest-fight | yes | Dwarf gang member (49), Slagilith (92) | melee | Slagilith, Dwarf gang member | Lobster 10 | Retain |
| S9-86 Another Slice of H.A.M. | quest-fight | yes | H.A.M. Archer (30), H.A.M. Mage (30), Sigmund (64) | other | H.A.M. Archer, H.A.M. Mage, Sigmund | Lobster 10 | Retain |
| S9-88 Mourning's End Part I | quest-fight | yes | Mourner (11) | melee | Mourner | Trout 3 | Retain |
| S9-89 Royal Trouble | quest-fight | yes | Giant Sea Snake (149) | melee | Giant Sea Snake | Lobster 10 | Retain |
| S9-90 Land of the Goblins | quest-fight | yes | Snothead (32), Snailfeet (56), Mosschin (88), Redeyes (121), Strongbones (184) | melee | Snothead, Snailfeet, Mosschin, Redeyes, Strongbones | Lobster 10 | Retain |
| S9-91 Defender of Varrock | quest-fight | yes | Armoured zombie (Zemouregal's Base) (82), Chaos Golem (70) | melee | Armoured zombie (Zemouregal's Base), Chaos Golem | Lobster 10 | Retain |
| S9-92 Rum Deal | quest-fight | yes | Evil spirit (150), Fever spider (49) | safespot | Evil spirit, Fever spider | Lobster 5 | Retain |
| S9-94 Swan Song | quest-fight | yes | Sea troll (79), Sea Troll Queen (170) | melee | Sea troll, Sea Troll Queen | Lobster 10 | Retain |
| S9-95 Cabin Fever | quest-fight | yes | Pirate (Cabin Fever) (57) | melee | Pirate (Cabin Fever) | Lobster 5 | Retain |
| S9-98 Mourning's End Part II | avoid | yes | Shadow (Temple of Light) (73) | run | Shadow (Temple of Light) | Lobster 10 | Retain |
| S9-99 Shadows of Custodia | quest-fight | yes | Strange creature (Shadows of Custodia) (93) | melee | Strange creature (Shadows of Custodia) | Lobster 10 | Retain |
| S9-100 The Great Brain Robbery | quest-fight | yes | Sorebones (57), Barrelchest (190) | safespot | Barrelchest, Sorebones | - | Retain |
| S9-101 The Slug Menace | quest-fight | yes | Slug Prince (62) | melee | Slug Prince | Lobster 5 | Retain |
| S9-103 Beneath Cursed Sands | quest-fight | yes | Head Menaphite Guard (174), Scarab Mage (119), Champion of Scabaras (379), Menaphite Akh (351) | melee | Head Menaphite Guard, Scarab Mage, Champion of Scabaras, Menaphite Akh | Lobster 20 | Retain |
| S9-104 My Arm's Big Adventure | quest-fight | yes | Baby Roc (75), Giant Roc (172) | melee | Baby Roc, Giant Roc | Lobster 10 | Retain |
| S9-106 Recipe for Disaster/Freeing Sir Amik Varze | quest-fight | yes | Evil Chicken (Recipe for Disaster) (159), Black dragon (227) | melee | Evil Chicken (Recipe for Disaster), Black dragon | Lobster 10 | Retain |
| S9-107 Horror from the Deep | quest-fight | yes | Dagannoth (Horror from the Deep) (100), Dagannoth Mother (100) | safespot | Dagannoth (Horror from the Deep), Dagannoth Mother | Lobster 5 | Retain |
| S9-108 Darkness of Hallowvale | quest-fight | yes | Vanstrom Klause (169) | run | Vanstrom Klause | - | Retain |
| S9-109 Spirits of the Elid | quest-fight | yes | White golem (75), Grey golem (75), Black golem (75) | melee | Black golem, Grey golem, White golem | Lobster 5 | Retain |
| S9-110 A Soul's Bane | quest-fight | yes | Angry unicorn (47), Fear reaper (42), Confusion beast (43), Hopeless creature (40), Tolna (46) | melee | Angry unicorn, Fear reaper, Confusion beast, Hopeless creature, Tolna | Lobster 10 | Retain |
| S9-111 The Fremennik Isles | quest-fight | yes | Ice troll female (82), Ice Troll King (122) | melee | Ice troll female, Ice Troll King | Lobster 20 | Retain |
| S9-112 Rag and Bone Man I | quest-fight | yes | Giant rat (3), Unicorn (15), Grizzly bear (21), Ram (2), Goblin (2), Big frog (10), Monkey (monster) (3), Giant bat (27) | melee | Giant rat, Unicorn, Grizzly bear, Ram, Goblin, Big frog, Monkey (monster), Giant bat | Lobster 5 | Retain |
| S9-113 Between a Rock... | quest-fight | yes | Scorpion (14), Arzinian Avatar of Ranging (75) | melee | Scorpion, Arzinian Avatar of Ranging | Lobster 5 | Retain |
| S9-114 Twilight's Promise | quest-fight | yes | Knight of Varlamore (Twilight's Promise) (81), Cultist (34) | melee | Knight of Varlamore (Twilight's Promise), Cultist | Lobster 10 | Retain |
| S9-115 Meat and Greet | quest-fight | yes | Dire Wolf Alpha (113), Minotaur (Meat and Greet) (193) | melee | Dire Wolf Alpha, Minotaur (Meat and Greet) | Lobster 10 | Retain |
| S9-116 The Heart of Darkness | quest-fight | yes | Emissary Brawler (86), Emissary Conjurer (71), Prince Itzla Arkan (167), Amoxliatl (226) | melee | Emissary Brawler, Emissary Conjurer, Prince Itzla Arkan, Amoxliatl | Lobster 20 | Retain |
| S9-117 Rag and Bone Man II | quest-fight | yes | Bat (6), Undead cow (2), Experiment (51), Werewolf (88), Ghoul (42), Zombie (13), Rat (1), Cave goblin (monster) (3), Jackal (21), Snake (desert) (5), Lizard (42), Vulture (31), Seagull (2), Ice giant (53), Mogre (60), Jogre (53), Moss giant (42), Fire giant (86), Jailer (47), Baby blue dragon (48), Mountain troll (69), Bunny (2), Basilisk (61), Dagannoth (Waterbirth Island) (88), Terrorbird (28), Wolf (11), Ogre (53), Zogre (44) | melee | Bat, Undead cow, Experiment, Werewolf, Ghoul, Zombie, Rat, Cave goblin (monster), Jackal, Snake (desert), Lizard, Vulture, Seagull, Ice giant, Mogre, Jogre, Moss giant, Fire giant, Jailer, Baby blue dragon, Mountain troll, Bunny, Basilisk, Dagannoth (Waterbirth Island), Terrorbird, Wolf, Ogre, Zogre | Lobster 20 | Retain |
| S9-118 Cold War | quest-fight | yes | Icelord (51) | melee | Icelord | Lobster 5 | Retain |
| S9-119 Grim Tales | quest-fight | yes | Glod (138) | melee | Glod | Lobster 10 | Retain |
| S9-120 Making Friends with My Arm | quest-fight | yes | Don't Know What (163), Mother (198) | melee | Don't Know What, Mother | Lobster 15 | Retain |
| S9-121 Desert Treasure I | quest-fight | yes | Dessous (139), Ice troll (124), Kamil (154), Fareed (167), Damis (174) | melee | Dessous, Ice troll, Kamil, Fareed, Damis | Lobster 20 | Retain |
| S9-122 The Curse of Arrav | quest-fight | yes | Golem guard (141), Arrav (339) | melee | Golem guard, Arrav | Lobster 20 | Retain |
| S9-123 Recipe for Disaster/Freeing King Awowogei | quest-fight | yes | Big Snake (84), Monkey Guard (167), Monkey Archer (86), Monkey Zombie (98) | melee | Big Snake, Monkey Guard, Monkey Archer, Monkey Zombie | Lobster 15 | Retain |
| S9-124 Recipe for Disaster/Defeating the Culinaromancer | quest-fight | yes | Agrith-Na-Na (146), Flambeed (149), Karamel (136), Dessourt (121), Gelatinnoth Mother (130), Culinaromancer (75) | melee | Agrith-Na-Na, Flambeed, Karamel, Dessourt, Gelatinnoth Mother, Culinaromancer | Shark 20 | Retain |
| S9-125 Ratcatchers | not-combat | yes | - | none | - | - | Retain |
| S9-126 A Ruff Situation | quest-fight | yes | Outlaw (A Ruff Situation) (23), Outlaw (A Ruff Situation) (22) | melee | Outlaw (A Ruff Situation) | Trout 3 | Retain |
| S9-129 Perilous Moons | quest-fight | yes | Sulphur Nagua (Perilous Moons) (98), Blue Moon (329), Blood Moon (329), Eclipse Moon (329) | melee | Sulphur Nagua (Perilous Moons), Blue Moon, Blood Moon, Eclipse Moon | Shark 20 | Retain |
| S9-131 A Taste of Hope | quest-fight | yes | Ranis Drakan (233), Vyrewatch (87) | melee | Ranis Drakan | Shark 20 | Retain |
| S9-132 The Path of Glouphrie | quest-fight | yes | Evil Creature (1), Warped Terrorbird (138) | melee | Warped Terrorbird, Evil Creature | Shark 10 | Retain |
| S9-133 A Shell of a Friend | quest-fight | yes | Leech (A Shell of a Friend) (39), SnelmLover500 (50) | melee | Leech (A Shell of a Friend), SnelmLover500 | Trout 3 | Retain |
| S9-134 Rag and Bone Man III | quest-fight | yes | Ancient Banshee (113), Skeletal Horror (220) | melee | Ancient Banshee, Skeletal Horror | Shark 10 | Retain |
| S9-135 Dream Mentor | quest-fight | yes | The Inadequacy (343), The Everlasting (223), The Untouchable (274), The Illusive (108) | melee | The Inadequacy, The Everlasting, The Untouchable, The Illusive | Shark 20 | Retain |
| S9-137 A New Leaf | quest-fight | yes | Gardener of Armadyl (64), Bandit cactus cultivator (57), Fermenter of chaos (53), Sir Loin (52), Goblin meat tenderiser (50) | melee | Gardener of Armadyl, Bandit cactus cultivator, Fermenter of chaos, Sir Loin, Goblin meat tenderiser | Lobster 10 | Retain |
| S9-138 A Kingdom Divided | quest-fight | yes | Judge of Yama (A Kingdom Divided) (168), Assassin (A Kingdom Divided) (132), Lizardman brute (75), Xamphur (239), Barbarian Warlord (91) | melee | Judge of Yama (A Kingdom Divided), Assassin (A Kingdom Divided), Lizardman brute, Xamphur, Barbarian Warlord | Shark 10 | Retain |
| S9-139 Legends' Quest | quest-fight | yes | Ranalph Devere (92), Irvig Senay (100), San Tojalon (106), Nezikchened (187) | melee | Ranalph Devere, Irvig Senay, San Tojalon, Nezikchened | Shark 10 | Retain |
| S9-140 Fairytale II - Cure a Queen | quest-fight | yes | Gorak (145) | melee | Gorak | Shark 10 | Retain |
| S9-141 Knight Waves Training Ground | quest-fight | yes | Sir Bedivere (110), Sir Pelleas (112), Sir Tristram (115), Sir Palomedes (118), Sir Lucan (120), Sir Gawain (122), Sir Kay (124), Sir Lancelot (127) | melee | Sir Bedivere, Sir Pelleas, Sir Tristram, Sir Palomedes, Sir Lucan, Sir Gawain, Sir Kay, Sir Lancelot | Monkfish 15 | Retain |
| S9-142 Lair of Tarn Razorlor | quest-fight | yes | Tarn (69) | melee | Tarn | Lobster 10 | Retain |
| S9-145 His Faithful Servants | quest-fight | yes | Verac the Defiled (115), Dharok the Wretched (115), Ahrim the Blighted (98), Torag the Corrupted (115), Karil the Tainted (98), Guthan the Infested (115) | melee | Verac the Defiled, Dharok the Wretched, Ahrim the Blighted, Torag the Corrupted, Karil the Tainted, Guthan the Infested | Shark 10 | Retain |
| S9-147 The Final Dawn | quest-fight | yes | Emissary Enforcer (196), Lucius (160), Chimalli (160), Ennius Tullus (306), Augur Metzli (396) | melee | Emissary Enforcer, Lucius, Chimalli, Ennius Tullus, Augur Metzli | Shark 10 | Retain |
| S9-148 Hopespear's Will | quest-fight | yes | Snothead (Hopespear's Will) (32), Snailfeet (Hopespear's Will) (56), Mosschin (Hopespear's Will) (88), Redeyes (Hopespear's Will) (121), Strongbones (Hopespear's Will) (184) | melee | Snothead (Hopespear's Will), Snailfeet (Hopespear's Will), Mosschin (Hopespear's Will), Redeyes (Hopespear's Will), Strongbones (Hopespear's Will) | Shark 10 | Retain |
| S9-151 The General's Shadow | quest-fight | yes | Bouncer (ghost) (160) | melee | Bouncer (ghost) | Lobster 10 | Retain |
| S9-152 Mage Arena I | quest-fight | yes | Kolodion (112) | safespot | Kolodion | - | Retain |
| S9-153 The Fremennik Exiles | quest-fight | yes | Basilisk Youngling (57), Monstrous Basilisk (The Fremennik Exiles) (135), Typhor (218), The Jormungand (363) | melee | Basilisk Youngling, Monstrous Basilisk (The Fremennik Exiles), Typhor, The Jormungand | Shark 10 | Retain |
| S9-154 Barbarian Training | quest-fight | yes | Mithril dragon (304) | other | Mithril dragon | Shark 10 | Retain |
| S9-155 Mage Arena II | quest-fight | yes | Porazdir (235), Justiciar Zachariah (348), Derwen (235) | other | Porazdir, Justiciar Zachariah, Derwen | Shark 15 | Retain |
| S9-156 Sins of the Father | quest-fight | yes | Kroy (133), Nail beast (141), Vampyre Juvinate (Sins of the Father) (119), Mutated Bloodveld (123), Damien Leucurte (204), Vanstrom Klause (Sins of the Father) (459) | melee | Kroy, Nail beast, Vampyre Juvinate (Sins of the Father), Mutated Bloodveld, Damien Leucurte, Vanstrom Klause (Sins of the Father) | Shark 20 | Retain |
| S9-157 Secrets of the North | quest-fight | yes | Evelot (148), Assassin (Secrets of the North) (262), Strange Creature (Secrets of the North) (368) | melee | Evelot, Assassin (Secrets of the North), Strange Creature (Secrets of the North) | Shark 20 | Retain |
| S9-159 Monkey Madness II | quest-fight | yes | Kruk (Monkey Madness II) (207), Kob (185), Keef (178), Tortured gorilla (142), Demonic gorilla (275), Glough (431) | melee | Kruk (Monkey Madness II), Kob, Keef, Tortured gorilla, Demonic gorilla, Glough | Shark 20 | Retain |
| S9-160 Dragon Slayer II | quest-fight | yes | Spawn (Dragon Slayer II) (100), Robert the Strong (224), Vorkath (392), Brutal green dragon (Dragon Slayer II) (227), Blue dragon (Dragon Slayer II) (111), Brutal red dragon (Dragon Slayer II) (289), Mithril dragon (Dragon Slayer II) (304), Galvek (608) | other | Spawn (Dragon Slayer II), Robert the Strong, Vorkath, Brutal green dragon (Dragon Slayer II), Blue dragon (Dragon Slayer II), Brutal red dragon (Dragon Slayer II), Mithril dragon (Dragon Slayer II), Galvek | Shark 20 | Retain |
| S9-161 Song of the Elves | quest-fight | yes | Mourner (Song of the Elves) (106), Paladin (Song of the Elves) (121), Iorwerth Archer (90), Arianwyn (212), Essyllt (236), Fragment of Seren (494) | other | Mourner (Song of the Elves), Paladin (Song of the Elves), Iorwerth Archer, Arianwyn, Essyllt, Fragment of Seren | Shark 20 | Retain |
| S9-162 While Guthix Sleeps | quest-fight | yes | Assassin (While Guthix Sleeps) (167), Mercenary axeman (131), Elite Black Knight (138), Surok Magis (265), Balance Elemental (524), Tormented Demon (450) | other | Assassin (While Guthix Sleeps), Mercenary axeman, Elite Black Knight, Surok Magis, Balance Elemental, Tormented Demon | Shark 20 | Retain |
| S9-163 Desert Treasure II - The Fallen Empire | quest-fight | yes | Ancient Guardian (Desert Treasure II) (153), Vardorvis (572), Kasonde (231), The Leviathan (593), Jhallan (491), Duke Sucellus (758), The Whisperer (587), Mysterious Figure (271), The Forsaken Assassin (252), Ketla the Unworthy (236), Kasonde the Craven (221), Persten the Deceitful (264) | other | Ancient Guardian (Desert Treasure II), Vardorvis, Kasonde, The Leviathan, Jhallan, Duke Sucellus, The Whisperer, Mysterious Figure, Persten the Deceitful | Shark 20 | Retain |
| S9-164 A Night at the Theatre | quest-fight | yes | Vyrewatch (105), Hespori (A Night at the Theatre) (302), The Maiden of Sugadinti (324), Pestilent Bloat (312), Nylocas Vasilias (301), Sotetseg (336), Xarpus (331), Verzik Vitur (425) | other | Vyrewatch, Hespori (A Night at the Theatre), The Maiden of Sugadinti, Pestilent Bloat, Nylocas Vasilias, Sotetseg, Xarpus, Verzik Vitur | Shark 20 | Retain |
| S9-165 The Blood Moon Rises | quest-fight | yes | Vyrewatch Sentinel (151), The Maiden of Sugadinti (324), Nylocas Vasilias (301), Wyrd (564), Lowerniel Drakan (1063) | other | Vyrewatch Sentinel, The Maiden of Sugadinti, Nylocas Vasilias, Wyrd, Lowerniel Drakan | Shark 20 | Retain |

## S1-06 The Restless Ghost

**Retain.** A skeleton appears at the altar while you take the ghost's skull; the quest does not need it dead.

Quest stage lines: 3.1.

Assumptions:

- Running away is enough: the skull is already in the bag when it appears.

Alternatives:

- Kill it for a little XP: not needed and not suggested.

Evidence:

- Quest stage line 3.1 (Quest Helper): it can be run from.
- Food is recommended only (Cooked chicken, Shrimps).

## S1-07 Misthalin Mystery

**Retain.** "Fight" on Abigale is a menu option of the mystery; no combat happens.

Quest stage lines: 7.4.

Evidence:

- Quest stage line 7.4: "no actual combat occurs".

## S1-14 Mudfoot's Big Adventure

**Retain.** Mudfoot's Big Adventure: three outlaws one after another, for an introduction to the combat triangle.

Quest stage lines: 1.0, 1.1, 1.3.

Assumptions:

- The bow and arrows of the first outlaw are used on the other two, as the quest suggests.

Alternatives:

- Wind Strike with the staff and runes of the second outlaw suits the last one best.

Changed:

- 2.264.0: new quest.

Evidence:

- OSRS Wiki Mudfoot's Big Adventure (rev 15420607) and Outlaw (Mudfoot's Big Adventure), read 2026-12-22.

## S2-03 Witch's Potion

**Retain.** Kill a rat for its tail and a giant rat for meat to burn.

Quest stage lines: 1.0, 1.2.

Assumptions:

- Level 1 to 3 rats are no danger to a character past the tutorial.

Alternatives:

- Raw beef from a cow works instead of rat meat (route text).

Evidence:

- Quest stage lines 1.0 and 1.2.

## S2-07 The Knight's Sword

**Deferred.** Mine blurite ore in the Asgarnian Ice Dungeon, where ice giants (53) and ice warriors (57) attack: run in, mine, leave.

Quest stage lines: 3.0.

Assumptions:

- The player does not fight them; the Trout (10, recommended) covers the hits taken on the way.

Problems:

- No in-game danger zone for the dungeon: the route has no surveyed area for it, so the game does not warn on entry.
- The app has no numbers for ice giants or ice warriors, so the food is not sized to the kit.

Alternatives:

- None in the route: blurite is only mined there.

Changed:

- 2.74.8: Trout ×10 (or Salmon) is a required item: the dungeon entry line already checks it in the bag.

Evidence:

- Step field "Dangerous" and quest stage line 3.0.
- dangerZones.json has no entry for the Asgarnian Ice Dungeon.

## S2-08 Vampyre Slayer

**Revised.** Kill Count Draynor (34, 35 hit points, hits up to 3) with the stake and the hammer.

Quest stage lines: 3.0, 3.2.

Assumptions:

- Melee with the stake, the hammer and the garlic in the inventory, as the step requires them. Estimated from the OSRS Wiki (fightMechanics.json): he restores 1 hit point and 1 drained level every 5 ticks; garlic at full health deals 10 damage, lowers his Attack and Strength by 10 and his Defence by 40, and adds 1 to your damage; hits that do not outpace the regeneration never finish the fight. A Fire Strike safespot behind the chair is the other way.

Problems:

- The Trout was only recommended, so readiness and the game's departure check never looked at it.

Alternatives:

- Safespot behind the chair with Fire Strike (route safespot text).

Changed:

- 2.66.0: Trout (10, or Salmon, Tuna, Lobster, Swordfish) is a required item: checked before leaving and sized up by the fight estimate when the kit needs more.
- 2.86.0: regeneration, the garlic and the stake-and-hammer finish are modelled from the Wiki; a kit that cannot outpace his regeneration is trained or upgraded first instead of ending in a review.

Evidence:

- Step field "Combat"; combatFoes.json (wiki infobox).
- Danger zones warn about the stake, the hammer and the garlic.
- OSRS Wiki Count Draynor (Strategy, Stat restoration), read 2026-11-10; src/data/authored/fightMechanics.json.

In-game danger zones: draynor-manor-stake, draynor-manor-hammer, draynor-manor-garlic.

## S2-09 Pirate's Treasure

**Retain.** The Gardener (level 4) appears when you dig in Falador Park; kill him and dig again.

Quest stage lines: 3.3.

Assumptions:

- Level 4 is no danger at this point of the route.

Evidence:

- Quest stage line 3.3.
- Step field "threats" since 2.86.1: the app estimates the fight with the player's kit, which proves the quest's "survival" requirement (OSRS Wiki, Gardener: level 4, 7 hit points, hits up to 1).

## S2-10 Prince Ali Rescue

**Revised.** Aggressive level 26 jail guards (hits up to 3) attack inside the Draynor jail while you give Joe the beer, tie up Lady Keli and free Prince Ali; the quest needs them only avoided.

Quest stage lines: 6.0.

Assumptions:

- Walking past is the route's method (OSRS Wiki, Prince Ali Rescue: "avoiding the aggressive level 26 jail guards"); no kill estimate drives preparation.

Problems:

- The route said nothing about the guards, so the quest's "evasion" requirement could never be shown met and the planner stopped at a check.

Alternatives:

- Fight them: not needed and not suggested.

Changed:

- 2.86.1: the walkthrough names the guards and says to walk past them; this run-past proves the evasion requirement.

Evidence:

- Quest stage route line 6.0; OSRS Wiki Jail guard (level 26, 32 hit points, hits up to 3), Prince Ali Rescue requirements, read 2026-11-11.

## S2-11 Ernest the Chicken

**Retain.** A level 22 skeleton attacks in Draynor Manor: the quest asks for the ability to defend yourself from it. Kill it, or take what you came for and leave.

Assumptions:

- The free Skeleton in combatFoes.json is level 21 (24 hit points, hits up to 3). The wiki article lists no level 22 version, so the estimate uses it.

Alternatives:

- Run past it: the quest does not need it dead.

Evidence:

- Quest requirement: the ability to defend from a level 22 Skeleton (OSRS Wiki, Ernest the Chicken).
- Step field "foes" since 2.85.0, so the app estimates the fight with the player's kit.

## S3-02 Black Knights' Fortress

**Revised.** Black Knights (33) attack inside the fortress while you listen at the grill and drop the cabbage.

Quest stage lines: 1.0.

Assumptions:

- The route does not need them dead: walk past, eat if they catch you. A full kill estimate (25 to 50 Trout for a character at this point) would overstate the need, so none drives the food.

Problems:

- The 5 Trout the step text asks for were only recommended: nothing checked them before the fortress.

Alternatives:

- Fight them or walk past quickly: the route does not need them dead.

Changed:

- 2.66.0: Trout ×5 (or better fish) is a required item.

Evidence:

- Step field "Disguise"; quest stage line 1.0; combatFoes.json (Black Knight, hostile).

## S3-03 Demon Slayer

**Revised.** Kill Delrith (27, 7 hit points, hits up to 3) with Silverlight while the dark wizards (7 and 20, magic up to 6) attack on sight.

Quest stage lines: 0.0, 1.0, 4.1.

Assumptions:

- Silverlight is the weapon: all damage dealt to Delrith is doubled while it is equipped (OSRS Wiki, Delrith). The circle is single-way combat, so the estimate fights the level 20 and the two level 7 dark wizards first with the same sword, then Delrith; the worst hit is the level 20 wizard's 6.

Problems:

- The Trout (5) was only recommended: the 25 Bones for Traiborn and the food do not fit the bag together, and the food was not tied to the fight's loadout.
- The app had no numbers for Delrith (the generator read an empty infobox field as the next line, fixed in v14) or the dark wizards, and Silverlight's doubled damage was not modelled, so the fight was not estimated.

Changed:

- 2.86.0: Delrith is a threat of the step, estimated with Silverlight's doubled damage after the three dark wizards (fightMechanics.json, combatFoes.json); the Trout is a required item of the fight loadout, taken after the bones.

Evidence:

- Step field "Combat"; quest stage line 4.1 (lines 0.0 and 1.0 are dialogue).
- Danger zone dark-wizards-varrock warns on the way.
- OSRS Wiki Delrith (Silverlight doubles all damage dealt), Demon Slayer (two level 7 and one level 20 dark wizard, single-way combat), read 2026-11-10.

In-game danger zones: dark-wizards-varrock.

## S3-04 Below Ice Mountain

**Revised.** Beat the Ancient Guardian (25, 40 hit points, hits up to 7) by mining the four Structural pillars while it keeps attacking.

Quest stage lines: 4.4.

Assumptions:

- The Wiki says it can be defeated in standard combat or by mining the four pillars. The pillars' mining time is not on the Wiki, so only the melee fight is estimated; the pillars stay the route's other way.

Problems:

- The 10 to 15 Trout or Salmon the step asks for were only recommended, and there is no bank before the fight.
- The step did not name the Guardian, so the method line never showed.
- With no estimate the planner stopped at "Review the combat strategy" for every account.

Alternatives:

- Mine the four Structural pillars (Mining 10, any pickaxe) while it keeps attacking.
- Fallback in the route: lure it to the east side and safespot it from the entrance passage with Ranged or Magic.

Changed:

- 2.66.0: Trout ×10 (or better food) is a required item; the Guardian is the step's threat, which shows the pillar method in the food card.
- 2.87.0: the melee fight is estimated and prepared like the other quest fights; the pillars are the other way in the route text.

Evidence:

- Step fields "Combat", "Two ways", "Bring", "Fallback: safespot"; combatFoes.json (Ancient Guardian, golem); OSRS Wiki Ancient Guardian and Structural pillar (no mining time), read 2026-11-11.

## S3-05 Shield of Arrav

**Retain.** Kill Jonny the Beard (2) for the report and the Weaponsmaster (23, 20 hit points, hits up to 3) for the crossbows.

Quest stage lines: 2.2, 3.2.

Assumptions:

- A max hit of 3 against a character with Attack 30 or more is no real danger.

Evidence:

- Quest stage lines 2.2 and 3.2; OSRS Wiki infobox of the Weaponsmaster (20 hit points, max hit 3), read 2026-10-18.

## S4-01 The Corsair Curse

**Revised.** Kill Ithoi the Navigator (35, 55 hit points, hits up to 6 with magic).

Quest stage lines: 3.0, 3.1.

Assumptions:

- Melee with the Adamant scimitar and a Strength potion dose; eat before your health falls to 12.

Problems:

- The step had no food at all: readiness said Ready with nothing to check.

Alternatives:

- Magic (quest stage line 3.0).

Changed:

- 2.66.0: Salmon ×10 (or Trout, Tuna, Lobster, Swordfish) is a required item, sized up by the fight estimate when the kit needs more.

Evidence:

- Step field "Combat"; combatFoes.json; threats.json (max hit 6).

## S4-02 The Ides of Milk

**Revised.** Beat Brutus (30, 58 hit points): plain hits up to 3 cannot kill in the quest, his specials (up to 19) can.

Quest stage lines: 4.0.

Assumptions:

- Dodging the specials is the real defence; the estimate still counts one hit of each special (every fifth attack, about 40% of your Hitpoints up to 19, OSRS Wiki Brutus/Strategies), so food and health cover a special that lands.

Problems:

- The step had no food at all.
- The estimate counted only his plain hits, so the food it gave was a lower bound.

Changed:

- 2.66.0: Trout ×5 is a required item, with the special's 19 in its note.
- 2.86.0: the specials are part of the estimate (fightMechanics.json): food, the health kept above a special and the training or kit that makes the fight safe all include them.

Evidence:

- Step field "Combat"; threats.json (melee 3, special 19).

## S5-03 Map piece 1: Melzar's Maze

**Revised.** Melzar's Maze: the marked rat, ghost, skeleton and zombie, Melzar the Mad (43, hits up to 5) in melee, the lesser demon from the safespot.

Quest stage lines: 0.1, 1.0, 2.0, 3.0.

Assumptions:

- The demon is fought with Water Strike from the safespot, where it cannot reach you: its estimate is the casts at your Magic level and worn magic bonus, with its 40% water weakness (Wiki), and the 50 casts of runes the step carries.

Problems:

- The demon had no estimate, so the planner ended Dragon Slayer in "Review the combat strategy".

Changed:

- 2.87.0: the safespot fight is estimated (fightMechanics.json safespot); Magic 5 for Water Strike is a during-quest requirement.

Evidence:

- Step fields; Salmon ×10 and 50 Water, Air and Mind runes required; combatFoes.json (elemental weakness from the infobox); danger zone for the demon.

In-game danger zones: melzar-lesser-demon.

## S5-08 The battle with the dragon Elvarg

**Revised.** Kill Elvarg (83, 80 health) with the Anti-dragon shield worn.

Quest stage lines: 1.2.

Assumptions:

- With the shield her fire hits up to 10; without it up to 70 (OSRS Wiki Dragonfire/Elvarg). The Wiki gives no share for her slash, magic and fire, so the estimate takes the worse attack for every swing; the shield's slot is never offered to another item.

Problems:

- The estimate counted only her slash (up to 8), so the fight was named partial and never assessed.

Alternatives:

- A Rune shortsword on Stab if owned.

Changed:

- 2.86.0: dragonfire is counted for every attack, 10 behind the worn Anti-dragon shield and 70 without; encounter preparation keeps the shield on and compares training, weapons and armour around it.

Evidence:

- Lobster 20+ required; the shield is a safety rule (readiness blocks without it, and a two-handed weapon is flagged).
- Danger zones on the boat and in the lair.

In-game danger zones: crandor-boarding, elvarg-lair.

## S7-01 Waterfall Quest

**Revised.** Walk past the fire giants (86) in the Waterfall dungeon to the west door; no weapons or armour are allowed in Glarial's tomb.

Quest stage lines: 4.7.

Assumptions:

- Walking past is the route's method (OSRS Wiki, Waterfall Quest quick guide: "avoid the fire giants"); no kill estimate drives preparation.

Problems:

- The route did not name the fire giants, so the quest's "evasion" requirement could never be shown met and the planner stopped at a check.

Alternatives:

- Fight them: not needed and not suggested.

Changed:

- 2.99.0: the route line says to avoid the fire giants; this run-past proves the evasion requirement.

Evidence:

- Quest stage route 4.7; OSRS Wiki Waterfall Quest/Quick guide, revision 15126652.

## S7-02 Fight Arena

**Revised.** Fight Arena: the Khazard Ogre (63), the scorpion (44) and Bouncer (137), each from behind a skeleton with Fire Bolt.

Quest stage lines: 1.1, 1.2, 1.5, 1.6.

Assumptions:

- All of them fight only up close, so the safespot holds.

Problems:

- No melee estimate applies.
- The in-game line before the fight checks 10 lobsters, but the food was recommended only: readiness could say ready while the arrow stopped for food.

Alternatives:

- A bow from the same cover.

Changed:

- 2.74.7: Lobster ×10 (or similar food) is a required item, as the fight line's bag check already demanded.
- 2.99.0: the step's threats name the opponent (combatFoes.json, Wiki infobox) and fightMechanics.json has the safespot with Fire Bolt: the fight is estimated.

Evidence:

- Step field "Magic from a safespot" and the safespot text (wiki quick guide).

## S7-03 Tree Gnome Village

**Revised.** Defeat the Khazard warlord (112, 170 hit points, hits up to 10) from the safespot by the dead tree with Fire Bolt.

Quest stage lines: 2.2, 2.3.

Assumptions:

- He gets caught between the wall and the tree; about 31 casts, 50 brought.

Problems:

- The in-game line before the fight checks 10 lobsters, but the food was not in the kit: readiness could say ready while the arrow stopped for food.

Changed:

- 2.74.7: Lobster ×10 (or similar food) is a required item, as the fight line's bag check already demanded.
- 2.99.0: the step's threats name the opponent (combatFoes.json, Wiki infobox) and fightMechanics.json has the safespot with Fire Bolt: the fight is estimated.

Evidence:

- Step field "Magic from a safespot" (wiki quick guide).

## S7-05 The Grand Tree

**Revised.** Kill the Black demon (172, 157 hit points, hits up to 16) from the spot north of the entrance ladder.

Quest stage lines: 2.0, 3.1, 5.0, 5.1.

Assumptions:

- The safespot holds for the whole fight; Water Bolt hits it harder.

Problems:

- The in-game line before the fight checks 10 lobsters, but the food was not in the kit: readiness could say ready while the arrow stopped for food.

Alternatives:

- Ranged or a halberd from the same spot.

Changed:

- 2.74.7: Lobster ×10 (or similar food) is a required item, as the fight line's bag check already demanded.
- 2.99.0: the step's threats name the opponent (combatFoes.json, Wiki infobox) and fightMechanics.json has the safespot with Fire Bolt, the spell of the step's kit: the fight is estimated.

Evidence:

- Step field "Magic from a safespot"; lines 2.0 and 3.1 are dialogue and an optional choice.

## S7-07 Witch's House

**Revised.** Witch's House: kill the Witch's experiment in all four forms without a break (levels 19, 30, 42 and 53, hits up to 5).

Quest stage lines: 1.3.

Assumptions:

- All four forms attack with melee and come one after another; the estimate adds the four fights (combatFoes.json, Wiki infobox versions).

Problems:

- New quest: no stage of the route fought the experiment before.

Alternatives:

- Safespot the first two forms with Magic or Ranged (OSRS Wiki strategy).

Changed:

- 2.101.0: the step's threats name the Witch's experiment and fightMechanics.json marks its four forms as fought in a row, so each form is estimated and the food adds up; Trout x5 (or similar food) is a required item.

Evidence:

- Quest stage route 1.3; OSRS Wiki Witch's experiment infobox (four versions) and Witch's House requirements, revision 15386155.

## S7-11 Monk's Friend

**Revised.** Monk's Friend: run past the thieves in the hideout under the stone circle to pick up the Child's blanket.

Quest stage lines: 0.2.

Assumptions:

- Running past is the requirement itself (OSRS Wiki: the ability to run past two level 14 thieves and one level 26); no kill estimate drives preparation.

Problems:

- New quest: the route did not name the thieves, so the evasion requirement could never be shown met.

Alternatives:

- Fight them: not needed and not suggested.

Changed:

- 2.105.0: the route line says to avoid the thieves; this run-past proves the evasion requirement.

Evidence:

- Quest stage route 0.2; OSRS Wiki Monk's Friend requirements, revision 15240952.

## S7-14 Jungle Potion

**Revised.** Jungle Potion: aggressive level 53 Jogres and level 46 Harpie Bug Swarms roam the jungle around Tai Bwo Wannai; the quest asks for the ability to defend yourself against them.

Assumptions:

- The Jogre is its normal version (level 53, 60 hit points); the GWD version is not in the jungle (combatFoes.json, Wiki infobox).

Problems:

- New quest: no stage of the route met these monsters before.

Alternatives:

- Run past them: the herbs do not need them dead.

Changed:

- 2.106.0: the step's foes name the Jogre and the Harpie Bug Swarm, so the defend requirement is estimated with the player's kit; Trout x5 (or similar food) is a required item.

Evidence:

- OSRS Wiki Jungle Potion requirements, revision 15390159; Jogre and Harpie Bug Swarm infoboxes.

## S7-16 Observatory Quest

**Revised.** Observatory Quest: the level 42 goblin guard at the kitchen gate has to be killed or trapped for the kitchen key.

Quest stage lines: 0.5.

Assumptions:

- The Goblin guard is the level 42 version with 43 hit points (Wiki infobox).

Problems:

- New quest: no stage of the route met this monster before.

Alternatives:

- Trap the guard by luring it onto the prison cell door.

Changed:

- 2.107.0: the step's foes name the Goblin guard, so the fight is estimated with the player's kit; Trout x5 (or similar food) is a required item.

Evidence:

- OSRS Wiki Observatory Quest and Goblin guard infobox.

## S7-17 Merlin's Crystal

**Revised.** Merlin's Crystal: defeat Sir Mordred (level 39, 38 hit points, hits up to 5) on the top floor of Keep Le Faye so Morgan le Faye appears.

Quest stage lines: 1.0, 1.1, 1.2, 5.1.

Assumptions:

- Sir Mordred is his only Wiki infobox version; the giant bat for bat bones is avoided by buying the bones.

Problems:

- New quest: no stage of the route met this monster before.

Alternatives:

- Flinch him with the stairs (Wiki strategy); he cannot be safespotted. The Renegade Knights on the way up can be run past.

Changed:

- 2.108.0: the step's threats name Sir Mordred, so the fight is estimated with the player's kit; Trout x5 (or similar food) is a required item and Bat bones are bought.

Evidence:

- OSRS Wiki Merlin's Crystal requirements and Sir Mordred infobox.

## S7-19 Holy Grail

**Revised.** Holy Grail: defeat the Black Knight Titan (level 120, 142 hit points, hits up to 15) on the Fisher Realm bridge; the killing blow must be dealt with Excalibur.

Quest stage lines: 2.0, 2.3, 2.5, 2.6, 3.4.

Assumptions:

- Magic and Ranged cannot hurt it (defence 1,000 on the Wiki infobox), so only melee is estimated; the switch to Excalibur for the last hit is not timed.

Problems:

- New quest: no stage of the route met this monster before.

Alternatives:

- Safespot or flinch it (Wiki requirements).

Changed:

- 2.109.0: the step's threats name the Black Knight Titan, so the fight is estimated with the player's kit; Lobster x10 (or similar food) is a required item.

Evidence:

- OSRS Wiki Holy Grail requirements and Black Knight Titan infobox.

## S8-01 Priest in Peril

**Revised.** Kill the Temple Guardian (30, 45 hit points, hits up to 3; immune to magic) and a Monk of Zamorak (30) for the key.

Quest stage lines: 1.1, 2.1.

Assumptions:

- Melee or Ranged; the monk can be safespotted with the pews.

Problems:

- The step named no threat and no food: readiness said Ready with nothing to check, and the app had no numbers for the Guardian.

Alternatives:

- Ranged.

Changed:

- 2.66.0: the Temple Guardian is in combatFoes.json (wiki infobox) and is the step's threat; Trout ×5 is a required item.

Evidence:

- Quest stage lines 1.1 and 2.1; OSRS Wiki infobox Temple Guardian, read 2026-10-18.

## S8-02 Nature Spirit

**Revised.** Kill three ghasts (30, 45 hit points, hits up to 3) in Mort Myre; they rot food in the bag.

Quest stage lines: 2.1.

Assumptions:

- Spare food covers what the ghasts rot.

Problems:

- The 15 lobsters the step text asks for were not in the item list.
- The app had no numbers for the Ghast, a members-only opponent.

Changed:

- 2.66.0: the Ghast is in combatFoes.json (members versions are used when there is no free one) and Lobster ×15 is a required item.

Evidence:

- Step field "Combat"; OSRS Wiki infobox Ghast, read 2026-10-18.

## S8-07 Creature of Fenkenstrain

**Revised.** Creature of Fenkenstrain: kill the level 51 experiment (40 hit points, hits up to 6) in the caves under the castle for the key, and run past the level 72 monsters.

Quest stage lines: 0.8.

Assumptions:

- The Experiment is its level 51 Wiki infobox version; the level 72 monsters are run past, not fought.

Problems:

- New quest: no stage of the route met these monsters before.

Alternatives:

- None for the key: the level 51 experiment drops it.

Changed:

- 2.110.0: the step's foes name the Experiment, so the kill is estimated with the player's kit and the run-past proves evasion; Lobster x5 (or similar food) is a required item.

Evidence:

- OSRS Wiki Creature of Fenkenstrain requirements and Experiment infobox.

## S8-08 Shades of Mort'ton

**Revised.** Shades of Mort'ton: kill five level 40 Loar Shades (38 hit points, hit up to 4) for their remains, and survive the shades while repairing the temple.

Quest stage lines: 1.2.

Assumptions:

- The Loar Shade is its level 40 Wiki infobox version; the temple onslaught is the same shades and uses the same food.

Problems:

- New quest: no stage of the route met this monster before.

Alternatives:

- Repair the temple on a busy world so the shades spread out (Wiki requirements).

Changed:

- 2.111.0: the step's foes name the Loar Shade, so the kills are estimated with the player's kit; Lobster x10 (or similar food) is a required item.

Evidence:

- OSRS Wiki Shades of Mort'ton requirements and Loar Shade infobox.

## S8-09 In Search of the Myreque

**Revised.** In Search of the Myreque: defeat the level 97 Skeleton Hellhound (55 hit points, hits up to 12) in the hidden room under Canifis.

Quest stage lines: 0.13.

Assumptions:

- The Skeleton Hellhound is its only Wiki infobox version; a Magic safespot is not modelled, so the melee estimate is the cautious one.

Problems:

- New quest: no stage of the route met this monster before.

Alternatives:

- Safespot it with Magic by luring it beside the chair (Wiki strategy).

Changed:

- 2.112.0: the step's threats name the Skeleton Hellhound, so the fight is estimated with the player's kit; Lobster x10 (or similar food) is a required item.

Evidence:

- OSRS Wiki In Search of the Myreque requirements and Skeleton Hellhound infobox.

## S9-01 Lost City

**Revised.** Kill zombies (25) with Fire Strike until one drops an axe, then the Tree Spirit (101, 85 hit points, hits up to 10) with Fire Strike from between the mushrooms to the south-west.

Quest stage lines: 2.2, 2.4.

Assumptions:

- The safespot between the south-west mushrooms holds.
- Magic 13 is required by the selected Fire Strike strategy, not by the quest unlock. Four Tuna (40 nominal HP) are a guide setup buffer, not a verified full-fight damage budget; 65 Fire Strike casts are a guide allowance, not the Wiki Crumble Undead estimate.

Problems:

- The chosen magic strategy had no runes in the kit; the instant teleport the wiki asks for to leave the dungeon was missing; no food in the item list and no numbers for the Tree Spirit in the app.

Alternatives:

- Melee with a Ring of recoil and a Prayer potion (wiki quick guide); the bronze axe is too weak.

Changed:

- 2.80.13: chosen-strategy Magic 13 checked; an explicitly labelled four-Tuna entry buffer shares readiness, Shopping and funding protection and returns to optional after the confirmed entry. Physical alternative bank withdrawals are named consistently in the app and plugin.
- 2.74.6: Fire Strike runes for a guide allowance of 65 casts (195 Fire, 130 Air, 65 Mind) and a Lumbridge teleport are required items and are checked on the Entrana line; the lines name the south-west mushroom safespot, the greater demons to run past and the Wilderness door.
- 2.99.0: the step's threats name the opponent (combatFoes.json, Wiki infobox) and fightMechanics.json has the safespot with Fire Strike: the fight is estimated.

Evidence:

- https://oldschool.runescape.wiki/w/Lost_City and https://oldschool.runescape.wiki/w/Entrana_Dungeon checked 2026-10-28 for strategy, food recommendation, axe acquisition and exit; no food quantity is prescribed. Existing boss statistics were not reverified in this batch; quest stage lines 2.2 and 2.4.

## S9-02 Fairytale I - Growing Pains

**Revised.** Kill the large Tanglefoot (111) with the Magic secateurs, the only thing that damages it.

Quest stage lines: 4.0, 4.2.

Assumptions:

- It can be flinched on a corner.

Problems:

- The 10 lobsters the in-game line checks before Zanaris were recommended only; no estimate (the secateurs are not in the gear data as a weapon).

Changed:

- 2.74.8: Lobster ×10 (or similar food) is a required item, as the line's bag check already demanded; the fight estimate stays open.
- 2.99.0: the Magic secateurs are in the gear data as quest kit and fightMechanics.json says only they damage it; the step's threat names it: the fight is estimated.

Evidence:

- Step field "Combat"; quest stage lines 4.0 and 4.2.

## S9-04 Monkey Madness I

**Revised.** Monkey Madness I: monkeys for bones (optional), and the Jungle Demon (195, hits up to 32) with Protect from Magic from three squares away.

Quest stage lines: 7.0, 8.1, 8.2, 8.3, 8.4, 11.0, 11.1.

Assumptions:

- Prayer 43 and the loadouts' lobsters (15, 15, 10).

Problems:

- The step said to hit the demon with Ranged, but no bow or arrows were in the kit or the final loadout.

Alternatives:

- The gnome method without Protect from Magic (wiki strategy); a Dwarf multicannon.

Changed:

- 2.74.6: a bow (Maple shortbow or the best one the player can wield) and 100 arrows are required items, in the final loadout and checked before the fight; the fight line follows the wiki strategy (stand still, Protect from Magic, three squares away, last hit yourself).
- 2.99.1: the step's threat names the Jungle Demon (combatFoes.json, Wiki infobox) and fightMechanics.json says Protect from Magic (Prayer 37) blocks all it does at three squares: the fight is estimated with the bow.

Evidence:

- Step fields "Requirements" and "Dangers"; safespot text; loadouts karamja, atoll, final; OSRS Wiki Jungle demon (ranged defence +0, magic +50, slash +50), read 2026-10-24.

## S9-06 Clock Tower

**Retain.** Clock Tower: collect the four cogs in the tower and its dungeon; the level 53 ogres in the dungeon are run past, not fought.

Assumptions:

- The quest needs only the ability to run past the level 53 ogres; no cog step asks for a kill.

Problems:

- Running past is planned, so no food is sized to the ogres.

Alternatives:

- None: every cog can be reached without a fight.

Changed:

- 2.122.0: new quest; the source prerequisite is run past.

Evidence:

- OSRS Wiki Clock Tower requirements: The ability to run past level 53 Ogres.

## S9-08 Death Plateau

**Retain.** Death Plateau: the quest goes up by Tenzing's secret path; the trolls that attack on the main path are never met.

Quest stage lines: 1.8.

Evidence:

- Quest stage line 1.8: the trolls "only attack you on the main path".

## S9-09 The Depths of Despair

**Retain.** The Depths of Despair: kill the Sand Snake (level 36, 60 hitpoints, hits up to 3) in the Crabclaw Caves; the sandcrab on the way is only an optional diary task.

Quest stage lines: 0.5, 0.8.

Assumptions:

- A max hit of 3 needs no food at the route's Members combat levels.

Alternatives:

- The wiki safespot along the west wall.

Changed:

- 2.126.0: new quest; the Sand Snake is in combatFoes.json.

Evidence:

- OSRS Wiki Sand Snake infobox: level 36, 60 hitpoints, max hit 3, crush, read 2026-11-16.

## S9-11 Elemental Workshop I

**Retain.** Elemental Workshop I: mining an elemental rock in the west room wakes an earth elemental (level 35, 35 hitpoints, hits up to 4); it must be killed for the ore.

Quest stage lines: 1.4, 2.1.

Assumptions:

- A max hit of 4 needs only a few fish at the route's Members combat levels.

Alternatives:

- Another player mining the rock (wiki note); not planned.

Changed:

- 2.128.0: new quest; the Earth elemental is in combatFoes.json.

Evidence:

- OSRS Wiki Earth elemental infobox: level 35, 35 hitpoints, max hit 4, crush, read 2026-11-16.

## S9-12 Big Chompy Bird Hunting

**Retain.** Big Chompy Bird Hunting: the chompy bird (level 6) is shot with the ogre bow and ogre arrows made in the quest; it does not fight back. The level 64 wolves and level 53 ogres of Feldip Hills are walked past, not fought; the wolf bones are bought.

Quest stage lines: 3.4.

Assumptions:

- Only the ogre bow and ogre arrows hurt a chompy, so no other kit or food is planned for it.
- Wolves and ogres are threats on the way, not objectives.

Alternatives:

- Killing the wolves for the 4 wolf bones (wiki: optional).

Changed:

- 2.129.0: new quest; Wolf level 64 and Ogre level 53 are in combatFoes.json; the chompy has no attack data.

Evidence:

- OSRS Wiki Big Chompy Bird Hunting requirements: the ability to defend against level 64 wolves and level 53 ogres, read 2026-11-16.

## S9-17 The Tourist Trap

**Retain.** The Tourist Trap: kill the Mercenary Captain (level 47, 80 hitpoints, hits up to 5) outside the Desert Mining Camp for the gate key.

Quest stage lines: 1.1, 1.2, 5.7.

Assumptions:

- Fletching 10 and Smithing 20 come with the route's Members combat levels; 5 trout cover a hit of 5 at most.

Alternatives:

- The wiki safespot near the camp.

Changed:

- 2.130.0: new quest; the Mercenary Captain is in combatFoes.json.

Evidence:

- OSRS Wiki Mercenary Captain infobox: level 47, 80 hitpoints, max hit 5, slash, read 2026-11-17.

## S9-19 Tale of the Righteous

**Retain.** Tale of the Righteous: kill the Corrupt Lizardman (level 46, 50 hitpoints, hits up to 6) past the magic gate.

Quest stage lines: 0.2, 0.5, 0.6, 0.7, 0.16.

Assumptions:

- 5 trout cover a hit of 6 at most at the route's Members combat levels.

Alternatives:

- Ranged with the bronze darts the quest already asks for.

Changed:

- 2.130.0: new quest; the Corrupt Lizardman is in combatFoes.json.

Evidence:

- OSRS Wiki Corrupt Lizardman infobox: level 46, 50 hitpoints, max hit 6, crush, read 2026-11-17.

## S9-20 The Lost Tribe

**Retain.** The Lost Tribe: the goblin generals refused to fight in the dialogue; nothing in the quest is fought.

Quest stage lines: 0.11.

Assumptions:

- The fight word is in a dialogue option, not an action.

Changed:

- 2.131.0: new quest; no fight.

Evidence:

- OSRS Wiki The Lost Tribe: no kills, read 2026-11-17.

## S9-21 Mountain Daughter

**Retain.** Mountain Daughter: kill the Kendal (level 70, 50 hitpoints, hits up to 9) in its cave north-east of the Mountain Camp lake.

Quest stage lines: 4.5, 4.6.

Assumptions:

- 10 lobsters cover a hit of 9 at most at the route's Members combat levels.

Alternatives:

- The wiki safespot in the cave.

Changed:

- 2.131.0: new quest; the Kendal is in combatFoes.json.

Evidence:

- OSRS Wiki The Kendal infobox: level 70, 50 hitpoints, max hit 9, crush, read 2026-11-17.

## S9-22 Getting Ahead

**Retain.** Getting Ahead: kill the Headless Beast (level 82, 100 hitpoints, hits up to 10) in the Kebos Lowlands mine cave.

Quest stage lines: 1.2.

Assumptions:

- 10 lobsters cover a hit of 10 at most at the route's Members combat levels.

Alternatives:

- The safespot from the south-west corner of the pond.

Changed:

- 2.131.0: new quest; the Headless Beast is in combatFoes.json.

Evidence:

- OSRS Wiki Headless Beast infobox: level 82, 100 hitpoints, max hit 10, slash, read 2026-11-17.

## S9-24 Scorpion Catcher

**Retain.** Scorpion Catcher: kill the Jailer (level 47, 47 hitpoints, hits up to 5) in the Black Knights' Base for the jail key; the black demons (level 172) and poison spiders (level 64) of Taverley Dungeon are walked past.

Assumptions:

- 10 lobsters cover the Jailer at the route's Members combat levels. The black demons and poison spiders are walked past, not step threats: threats are planned as fights, and a level 172 demon is not one to plan.

Alternatives:

- The Legends Guild sells the dusty key, which skips the Jailer.

Changed:

- 2.132.0: new quest; the Jailer, black demon and poison spider are in combatFoes.json.

Evidence:

- OSRS Wiki Scorpion Catcher requirements and Jailer infobox (level 47, max hit 5), read 2026-11-17.

## S9-25 Icthlarin's Little Helper

**Retain.** Icthlarin's Little Helper: kill the Possessed Priest (level 91, 90 hitpoints, hits up to 6 with magic) and one Apparition guardian (level 75 to 81, hits up to 9).

Quest stage lines: 1.0, 3.2, 5.4.

Assumptions:

- 10 lobsters cover a hit of 9 at most; the guardian is chosen by the player's stats, so the strongest (Het, level 81) is planned.

Alternatives:

- The guardians can be safespotted on the central table.

Changed:

- 2.132.0: new quest; the Possessed Priest and the Apparitions are in combatFoes.json.

Evidence:

- OSRS Wiki Icthlarin's Little Helper kills: Possessed Priest level 91, Apparitions 75 to 81, read 2026-11-17.

## S9-27 Hazeel Cult

**Retain.** Hazeel Cult: on Ceril's side, kill Alomone (level 13, 25 hitpoints, hits up to 2) in the cult's hideout.

Quest stage lines: 0.10.

Assumptions:

- 5 trout are a margin; Alomone hits 2 at most.

Alternatives:

- Hazeel's side has no fight.

Changed:

- 2.133.0: new quest; Alomone is in combatFoes.json.

Evidence:

- OSRS Wiki Alomone infobox: level 13, 25 hitpoints, max hit 2, read 2026-11-17.

## S9-28 Troll Stronghold

**Retain.** Troll Stronghold: beat Dad (level 101, 120 hitpoints, hits up to 27) and kill a Troll General (level 113, 140 hitpoints, hits up to 38), both with Fire Bolt from a safespot.

Quest stage lines: 0.0, 0.1, 0.2, 1.0, 1.2.

Assumptions:

- Both fight only up close, so the safespot holds; the staff of fire pays the fire runes.

Alternatives:

- Ranged from the same spots.

Changed:

- 2.133.0: new quest; Dad and the Troll General are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki Troll Stronghold kills: Dad and the Troll General can be safespotted; infoboxes read 2026-11-17.

## S9-30 Eadgar's Ruse

**Retain.** Eadgar's Ruse: killing Berry is only the way to free Eadgar if Troll Stronghold has not; the route finishes Troll Stronghold first, and the other line warns against drinking the vodka.

Quest stage lines: 0.2, 1.0.

Assumptions:

- Troll Stronghold (S9-28) is a prerequisite, so Eadgar is already free.

Changed:

- 2.134.0: new quest; no fight on the route.

Evidence:

- OSRS Wiki Eadgar's Ruse: no kills, read 2026-11-17.

## S9-33 Ghosts Ahoy

**Retain.** Ghosts Ahoy: kill the level 32 giant lobster (32 hitpoints, hits up to 4) that comes out of the chest in the wrecked ship west of Port Phasmatys.

Quest stage lines: 2.7.

Assumptions:

- It can despawn mid-fight; searching the chest again restarts it.

Changed:

- 2.137.0: new quest; the lobster is in combatFoes.json.

Evidence:

- OSRS Wiki Giant lobster (Ghosts Ahoy): level 32, 32 hitpoints, max hit 4, read 2026-11-17.

## S9-38 Death to the Dorgeshuun

**Retain.** Death to the Dorgeshuun: kill the three level 22 H.A.M. guards (30 hitpoints, hit up to 3) beside Zanik, then Sigmund (level 50, 60 hitpoints, hits up to 5) in the mill.

Quest stage lines: 0.17, 0.27, 0.31.

Assumptions:

- Zanik hits Sigmund first; he mostly prays against missiles, so melee lands.

Alternatives:

- Magic also works (the wiki names melee or magic).

Changed:

- 2.138.0: new quest; Sigmund and the guards are in combatFoes.json.

Evidence:

- OSRS Wiki Sigmund (level 50, 60 hitpoints, max hit 5) and H.A.M. Guard level 22, read 2026-11-18.

## S9-39 Watchtower

**Retain.** Watchtower: kill Gorad (level 68, 80 hitpoints, hits up to 7) on the island west of Yanille for his tooth; the level 111 blue dragons of the Ogre Enclave are walked past.

Quest stage lines: 1.4.

Assumptions:

- Gorad can be safespotted; the route fights him in melee with food.
- The blue dragons are not fought: the route walks past them to the Rock of Dalgroth.

Alternatives:

- Safespot Gorad with Ranged or Magic (wiki).

Changed:

- 2.139.0: new quest; Gorad is in combatFoes.json.

Evidence:

- OSRS Wiki Gorad: level 68, 80 hitpoints, max hit 7, read 2026-11-18.

## S9-41 Elemental Workshop II

**Retain.** Elemental Workshop II: mining an elemental rock wakes an earth elemental (level 35, 35 hitpoints, hits up to 4); two are killed for the ore.

Assumptions:

- Three fish cover two earth elementals at the route's Members combat levels.

Alternatives:

- Two elemental bars from an earlier visit skip the fights.

Changed:

- 2.139.0: new quest; the Earth elemental is in combatFoes.json.

Evidence:

- OSRS Wiki Elemental Workshop II: kill 2 earth elementals for the ore, read 2026-11-18.

## S9-42 The Feud

**Retain.** The Feud: kill the Tough Guy (level 75, 75 hitpoints, hits up to 7) and the Bandit champion (level 70, 50 hitpoints, hits up to 10) in Pollnivneach.

Quest stage lines: 6.1, 6.4.

Assumptions:

- Both can be safespotted (a bush for the Tough Guy, a chair for the champion); the route fights them in melee with food.

Alternatives:

- Safespot both with Ranged or Magic (wiki).

Changed:

- 2.140.0: new quest; both are in combatFoes.json.

Evidence:

- OSRS Wiki Tough Guy (level 75, max hit 7) and Bandit champion (level 70, max hit 10), read 2026-11-18.

## S9-43 The Eyes of Glouphrie

**Retain.** The Eyes of Glouphrie: kill six evil creatures (1 hitpoint each) around the Tree Gnome Stronghold.

Quest stage lines: 7.1.

Assumptions:

- One hit each; two fish are a margin, not a need.

Changed:

- 2.140.0: new quest; the evil creature is in combatFoes.json.

Evidence:

- OSRS Wiki The Eyes of Glouphrie: six evil creatures with 1 hitpoint, read 2026-11-18.

## S9-44 Shilo Village

**Retain.** Shilo Village: defeat Nazastarool's three forms (zombie 91, skeleton 68, ghost 93; 70 to 80 hitpoints, hits up to 9) with Fire Bolt from behind the dolmen; the undead ones (levels 61 to 73) in the tomb tunnels are walked past.

Quest stage lines: 3.0, 3.8, 3.9.

Assumptions:

- The dolmen safespot holds for all three forms; sixty Fire Bolts cover them.
- The undead ones are not fought; ten fish cover the tunnels.

Alternatives:

- Crumble Undead hits harder, but the spell is not in the spell data yet.

Changed:

- 2.140.0: new quest; the three forms are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki Nazastarool: three forms, safespot around the dolmen, read 2026-11-18.

## S9-45 Biohazard

**Retain.** Biohazard: kill the mourner (level 13, 19 hitpoints, hits up to 2) upstairs in the Mourners' Headquarters for the key to the caged area.

Quest stage lines: 1.8.

Assumptions:

- Two fish are a margin at the route's combat levels.

Changed:

- 2.141.0: new quest; the mourner is in combatFoes.json.

Evidence:

- OSRS Wiki Mourner (boss): level 13, 19 hitpoints, max hit 2, read 2026-11-18.

## S9-46 Haunted Mine

**Retain.** Haunted Mine: kill Treus Dayth (level 95, 100 hitpoints, hits up to 15 with ranged and 8 with crush) in the north of the mine; he has no safespot.

Quest stage lines: 3.0, 6.7, 6.8.

Assumptions:

- Fifteen lobsters cover the fight; his cranes and carts are avoided by not standing next to them.

Problems:

- The crane and cart hits are not modelled.

Alternatives:

- Crumble Undead or air spells hit his weakness (wiki).

Changed:

- 2.141.0: new quest; Treus Dayth is in combatFoes.json.

Evidence:

- OSRS Wiki Treus Dayth: level 95, 100 hitpoints, max hit 15, read 2026-11-18.

## S9-48 Tower of Life

**Retain.** Tower of Life: the swordchick is an optional Ardougne Diary kill after the quest; the route does not make one.

Quest stage lines: 4.6.

Assumptions:

- The quest completes before the optional diary task.

Changed:

- 2.142.0: new quest; no fight on the route.

Evidence:

- OSRS Wiki Tower of Life: no required kills, read 2026-11-18.

## S9-49 The Ribbiting Tale of a Lily Pad Labour Dispute

**Retain.** The Ribbiting Tale: defeat Cuthbert, Lord of Dread (level 1, 1 hitpoint) at the Locus Oasis.

Quest stage lines: 0.12.

Assumptions:

- Level 1 with 1 hitpoint is no danger at this point of the route.

Changed:

- 2.142.0: new quest; Cuthbert is in combatFoes.json.

Evidence:

- OSRS Wiki Cuthbert, Lord of Dread: level 1, 1 hitpoint, read 2026-11-18.

## S9-50 Death on the Isle

**Retain.** Death on the Isle: fight Adala (level 49) after the accusation, then Naiatli and Clodius in the theatre, all with no equipment; the quest says you cannot die to them.

Quest stage lines: 0.18, 0.26.

Assumptions:

- The wiki says the two fights are fought with no equipment and cannot kill the player.

Changed:

- 2.142.0: new quest; scripted fights that cannot be lost.

Evidence:

- OSRS Wiki Death on the Isle: kills field, read 2026-11-18.

## S9-53 What Lies Below

**Retain.** What Lies Below: kill 5 outlaws (level 32, 20 hitpoints, hits up to 3) west of the Grand Exchange, then fight King Roald (level 47, 75 hitpoints, hits up to 3) until the beacon ring stops him.

Quest stage lines: 0.1.

Assumptions:

- Two trout cover both fights; King Roald cannot die, the beacon ring ends the fight at 1 hitpoint.

Changed:

- 2.144.0: new quest; Outlaw and King Roald are in combatFoes.json.

Evidence:

- OSRS Wiki Outlaw and King Roald: levels 32 and 47, max hit 3, read 2026-11-18.

## S9-54 Scrambled!

**Retain.** Scrambled!: kill the large chicken (level 16, hits up to 2) up close, then the jaguar (level 88, 85 hitpoints, hits up to 8) and the red dragon (level 106, 100 hitpoints, hits up to 10) with Fire Bolt from their safespots.

Assumptions:

- Sixty Fire Bolts cover both safespot fights; three trout cover the chicken.

Alternatives:

- Ranged from the same safespots works too (wiki).

Changed:

- 2.144.0: new quest; the three foes are in combatFoes.json and the two safespots in fightMechanics.json.

Evidence:

- OSRS Wiki Scrambled!: kills field with safespots, read 2026-11-18.

## S9-55 The Fremennik Trials

**Retain.** The Fremennik Trials: kill Lanzig (level 48, 50 hitpoints, hits up to 6) until a lyre drops (about 1 in 17), kill the Draugen (level 69, 60 hitpoints, hits up to 7) found with the hunter's talisman, and fight Koschei the Deathless without weapons, armour or runes; dying to Koschei is safe.

Quest stage lines: 1.6, 3.0, 3.4, 5.1, 5.4, 5.5.

Assumptions:

- Twenty lobsters cover the Draugen and the Lanzig kills; Koschei cannot kill the player, so he needs no food.
- The lyre comes from Lanzig, Borrokar, Lensa or Freidir; crafting one needs Woodcutting 40, Fletching 25 and Crafting 40.

Alternatives:

- Craft the lyre instead (Woodcutting 40, Fletching 25, Crafting 40).

Changed:

- 2.145.0: new quest; Draugen and Lanzig are in combatFoes.json.

Evidence:

- OSRS Wiki Draugen: level 69, 60 hitpoints, max hit 7; Lanzig: level 48, 50 hitpoints, lyre 30/512; read 2026-11-18.

## S9-56 Olaf's Quest

**Retain.** Olaf's Quest: kill a skeleton fremennik (level 40, 25 hitpoints, hits up to 5) up close for the key, then Ulfric (level 100, 60 hitpoints, hits up to 11) with Fire Bolt from a safespot; the brine rat is an optional diary kill.

Quest stage lines: 2.2, 2.3, 3.0.

Assumptions:

- Twenty Fire Bolts cover Ulfric from the safespot; three trout cover the skeleton.

Alternatives:

- Ranged from the same safespot works too (wiki).

Changed:

- 2.146.0: new quest; the skeleton and Ulfric are in combatFoes.json and the safespot in fightMechanics.json.

Evidence:

- OSRS Wiki Olaf's Quest: kills field, Ulfric safespottable, read 2026-11-18.

## S9-57 In Aid of the Myreque

**Retain.** In Aid of the Myreque: kill two vampyre juvinates (level 50, 60 hitpoints, hits up to 5) and Gadderanks (level 35, 20 hitpoints, hits up to 3) in the shop, then the juvinates that attack Ivan Strom on the trek; the juvinates take damage only from the blessed silver sickle.

Quest stage lines: 2.5, 3.3.

Assumptions:

- The blessed silver sickle from Nature Spirit is wielded for the juvinates (fightMechanics.json); fourteen salmon cover both fights.

Problems:

- The trek juvinates are level 75 or four level 50s depending on the route Ivan takes; the estimate uses level 50.

Alternatives:

- Efaritay's aid with any weapon, a Wolfbane dagger or Silverlight also damage juvinates.

Changed:

- 2.147.0: new quest; Gadderanks and the juvinates are in combatFoes.json and the sickle rule in fightMechanics.json.

Evidence:

- OSRS Wiki In Aid of the Myreque: kills and items fields, read 2026-11-18.

## S9-59 Recipe for Disaster/Freeing the Mountain Dwarf

**Retain.** Recipe for Disaster, Freeing the Mountain Dwarf: without ice gloves, kill an icefiend (level 13, hits up to 2) on Ice Mountain to cool the rock cake.

Assumptions:

- Two trout (heals 7) cover the fight; ice gloves skip it.

Alternatives:

- Ice gloves from the Ice Queen let you pick up the hot cake and skip the fight.

Changed:

- 2.148.0: new quest; Icefiend is in combatFoes.json.

Evidence:

- OSRS Wiki Recipe for Disaster/Freeing the Mountain Dwarf: requirements, read 2026-11-18.

## S9-60 Recipe for Disaster/Freeing Pirate Pete

**Retain.** Recipe for Disaster, Freeing Pirate Pete: underwater, kill 5 mudskippers (level 30/31, hits up to 4) for their hides and a crab (level 21/23, hits up to 3) for its meat.

Quest stage lines: 1.4, 1.6.

Assumptions:

- Five trout (heals 7) cover the dives; the estimate uses the level-31 mudskipper and level-23 crab.

Alternatives:

- Any weapon works; the fights are short and the diving helmet keeps you breathing.

Changed:

- 2.148.0: new quest; mudskippers and crabs are in combatFoes.json.

Evidence:

- OSRS Wiki Recipe for Disaster/Freeing Pirate Pete: kills and items fields, read 2026-11-18.

## S9-61 Recipe for Disaster/Freeing Skrach Uglogwee

**Retain.** Recipe for Disaster, Freeing Skrach Uglogwee: kill the level-9 Jubbly that lands by the balloon toad, with the ogre bow and ogre arrows; it does not fight back.

Quest stage lines: 2.3.

Assumptions:

- The Jubbly only lands to eat the toad and has no attack; the Wiki gives it no combat stats, so nothing is estimated.

Alternatives:

- Another balloon toad brings another Jubbly if the first is lost or burnt.

Changed:

- 2.148.0: new quest; the ogre bow is kept from Big Chompy Bird Hunting.

Evidence:

- OSRS Wiki Recipe for Disaster/Freeing Skrach Uglogwee quick guide, read 2026-11-18.

## S9-62 A Porcine of Interest

**Retain.** A Porcine of Interest: kill Sourhog (level 37, 40 hitpoints, hits up to 6) in the cave under the Strange Hole east of Draynor Manor, wearing the reinforced goggles from Spria.

Quest stage lines: 0.7.

Assumptions:

- The reinforced goggles are worn, which keeps its hits at 6; four trout (heals 7) cover the fight.

Problems:

- Without the goggles its saliva hits 20-30 and drains Attack and Defence; the route tells you to equip them first.

Alternatives:

- Any weapon works; a knife or slash weapon cuts off the foot afterwards.

Changed:

- 2.149.0: new quest; Sourhog is in combatFoes.json.

Evidence:

- OSRS Wiki Sourhog infobox and A Porcine of Interest quick guide, read 2026-11-19.

## S9-63 Tai Bwo Wannai Trio

**Retain.** Tai Bwo Wannai Trio: kill a level-3 monkey with Wind Strike for its corpse; Tamayu fights the Shaikahan himself.

Quest stage lines: 2.4, 2.5, 3.1.

Assumptions:

- Melee does no damage to the monkey, so the route plans air and mind runes for Wind Strike; a level-3 monkey cannot threaten the player.

Alternatives:

- A bow or a halberd also kills the monkey.

Changed:

- 2.149.0: new quest.

Evidence:

- OSRS Wiki Tai Bwo Wannai Trio quick guide, read 2026-11-19.

## S9-64 Shadow of the Storm

**Retain.** Shadow of the Storm: kill Agrith Naar (level 100, 95 hitpoints, hits up to 10) in the Uzer temple; the final blow must be dealt with Silverlight.

Quest stage lines: 3.1.

Assumptions:

- The estimate fights him with Silverlight throughout (fightMechanics.json); ten lobsters (heals 12) are a margin.

Problems:

- He also casts magic for up to 10; the estimate uses his crush attack, the first style the Wiki lists.

Alternatives:

- He can be flinched by standing behind the north-western torch.

Changed:

- 2.149.0: new quest; Agrith Naar is in combatFoes.json and fights with Silverlight.

Evidence:

- OSRS Wiki Agrith Naar infobox and Shadow of the Storm quick guide, read 2026-11-19.

## S9-65 Troll Romance

**Retain.** Troll Romance: kill Arrg (level 113, 140 hitpoints) in the arena with Fire Bolt from the safespot behind the mountain wall to the west, by the fence.

Quest stage lines: 3.1, 3.2.

Assumptions:

- From the safespot he cannot reach you; six lobsters cover the hits taken while leading him there (up to 38 melee, 30 ranged).

Problems:

- His Magic defence is 200, so many Fire Bolts miss: about 35 casts by the estimate (up to 51); the step plans runes for 60.

Alternatives:

- Protection prayers against his switching melee and ranged attacks, as the Wiki describes, instead of the safespot.

Changed:

- 2.150.0: new quest; Arrg is in combatFoes.json and fought from the safespot (fightMechanics.json).

Evidence:

- OSRS Wiki Arrg infobox and Troll Romance quick guide, read 2026-11-19.

## S9-66 Underground Pass

**Retain.** Underground Pass: kill the three paladins (Sir Jerro, Sir Carl, Sir Harry, level 62), the three demons (Doomion, Holthion, Othainian, level 91), Kalrag (level 89) and a disciple of Iban (level 13).

Quest stage lines: 1.13, 2.4, 3.7, 4.0, 5.1, 5.3.

Assumptions:

- Every foe hits for at most 9; twenty lobsters (heals 12) cover the fights and the agility traps.

Problems:

- Kalrag stops hitting under Protect from Melee, which the estimate does not count.

Alternatives:

- The Wiki marks the paladins and demons as easy to safespot.

Changed:

- 2.150.0: new quest; all eight foes are in combatFoes.json.

Evidence:

- OSRS Wiki Underground Pass kills field and the foes' infoboxes, read 2026-11-19.

## S9-68 Regicide

**Retain.** Regicide: kill the Tyras guard (level 110) that spawns in the second forest, with Fire Bolt from a safespot.

Quest stage lines: 1.9, 4.1.

Assumptions:

- The Wiki says the guard can be safespotted with Ranged, Magic or a halberd; from the safespot it cannot reach you, and ten lobsters cover the traps and the walk to it.

Problems:

- Its Magic defence is -10, so most Fire Bolts land; the step plans a staff of fire and runes for 30 casts.

Alternatives:

- Melee with food, as the Wiki allows, instead of the safespot.

Changed:

- 2.151.0: new quest; the Tyras guard is in combatFoes.json and fought from the safespot (fightMechanics.json).

Evidence:

- OSRS Wiki Tyras guard infobox and Regicide requirements, read 2026-11-19.

## S9-69 Roving Elves

**Retain.** Roving Elves: kill a Moss Guardian (level 84, 120 hitpoints) in Glarial's Tomb bare-handed for the consecration seed.

Quest stage lines: 1.2.

Assumptions:

- Glarial's Tomb lets in no weapons, armour or runes, so the estimate fights it with no weapon and no armour (fightMechanics.json bare); twelve lobsters cover the hits.

Problems:

- Unarmed melee with no Strength bonus makes it a long fight against 120 hitpoints.

Alternatives:

- Protect from Melee (Prayer 43), a ring of recoil or flinching by the south-eastern pillar, as the Wiki describes.

Changed:

- 2.151.0: new quest; the Moss Guardian is fought bare-handed (fightMechanics.json bare).

Evidence:

- OSRS Wiki Moss Guardian infobox, Glarial's Tomb restricted items and Roving Elves walkthrough, read 2026-11-19.

## S9-70 Recruitment Drive

**Retain.** Recruitment Drive: defeat Sir Leye (level 20, 20 hitpoints) in Sir Kuam's test room, with no armour, food or potions.

Quest stage lines: 0.3, 0.4.

Assumptions:

- The test rooms allow no items, so the estimate fights him unarmed with no armour and no food (fightMechanics.json bare, noFood); the steel warhammer in the room only makes it faster.

Problems:

- If the fight needed food it could not be planned: the estimate flags that as unmodelled.

Alternatives:

- Prayer is allowed; the Wiki advises 25 Attack, Defence, Strength and Hitpoints.

Changed:

- 2.152.0: new quest; Sir Leye is fought bare-handed without food (fightMechanics.json).

Evidence:

- OSRS Wiki Sir Leye infobox and Recruitment Drive quick guide, read 2026-11-19.

## S9-71 Wanted!

**Retain.** Wanted!: kill a level 32 Black Knight in Taverley Dungeon for Lord Daquarius, then Solus Dellagar (40 hitpoints, max hit 4) in the Rune Essence mine.

Quest stage lines: 1.3, 4.1.

Assumptions:

- Four lobsters cover both fights; the Black Knight sets the kit.

Problems:

- Solus has no combat level and a blank attack bonus on the Wiki, so he is not estimated: 40 hitpoints and a max hit of 4 make him weaker than the knight.

Alternatives:

- Any melee kit that beats the knight.

Changed:

- 2.152.0: new quest; the Black Knight is in combatFoes.json.

Evidence:

- OSRS Wiki Black Knight (Wanted!) and Solus Dellagar infoboxes, Wanted! walkthrough, read 2026-11-19.

## S9-75 The Ascent of Arceuus

**Retain.** The Ascent of Arceuus: kill five Tormented Souls (level 16, max hit 2) and then the Trapped Soul (level 30, max hit 4) for Mori.

Quest stage lines: 0.4, 0.5, 0.12.

Assumptions:

- Three lobsters cover the souls; the Trapped Soul sets the kit.

Alternatives:

- Any melee kit that beats the Trapped Soul; it is weak to air spells.

Changed:

- 2.153.0: new quest; both souls are in combatFoes.json.

Evidence:

- OSRS Wiki Tormented Soul and Trapped Soul infoboxes, The Ascent of Arceuus quick guide, read 2026-11-19.

## S9-77 Contact!

**Retain.** Contact!: kill the level 191 Giant Scarab (130 hitpoints, max hit 20) by the chasm under Sophanem; it summons level 68 scarab mages, locust rangers and locust lancers in turn.

Quest stage lines: 0.14.

Assumptions:

- Fifteen lobsters cover the scarab; Protect from Melee up close cuts its own hits.
- The dungeon's locust riders and scarab mages are passed under protection prayers, not fought.

Problems:

- The summoned minions add hits the estimate does not count: mages up to 17, rangers up to 22, lancers up to 15 (OSRS Wiki).

Alternatives:

- Ranged or Magic from the south-west corner with Protect from Missiles, where the melee lancers cannot reach (OSRS Wiki).

Changed:

- 2.154.0: new quest; the Giant Scarab is in combatFoes.json.

Evidence:

- OSRS Wiki Giant scarab and Contact! quick guide, read 2026-11-20.

## S9-79 Heroes' Quest

**Retain.** Heroes' Quest: kill the level 47 Jailer in the Black Knights' base for the jail key, the level 111 Ice Queen under White Wolf Mountain for the ice gloves, and the level 2 Entrana firebird bare-handed for the fire feather.

Quest stage lines: 3.3.

Assumptions:

- Ten lobsters cover the Jailer and the Ice Queen; the Ice Queen sets the kit.
- Entrana allows no weapons or armour, so the firebird is fought bare-handed (fightMechanics.json bare).

Problems:

- Phoenix Gang members also kill Grip (level 26, max hit 3) with Ranged or Magic; the step leaves him out because Black Arm members never fight him.

Alternatives:

- Black Arm Gang members skip Grip; their partner kills him.

Changed:

- 2.155.0: new quest; the Jailer, Ice Queen and Entrana firebird are in combatFoes.json.

Evidence:

- OSRS Wiki Heroes' Quest quick guide, Ice Queen, Jailer, Entrana firebird and Grip infoboxes, read 2026-11-20.

## S9-81 Lunar Diplomacy

**Retain.** Lunar Diplomacy: kill level 111 Suqahs outside the Lunar Isle town for a tooth, a special tiara and 4 hides, then defeat Me (level 79) in the Dream World.

Quest stage lines: 3.2, 5.7, 13.0, 13.1.

Assumptions:

- Fifteen lobsters cover several Suqahs and Me; the Suqahs set the kit.
- Me can be safespotted, and gear cannot be changed once the fight starts (OSRS Wiki).

Problems:

- How many Suqahs drop the tooth, the tiara and 4 hides is random, so the food is an estimate.

Alternatives:

- Safespot Me with Ranged or Magic, equipped before entering the Dream World.

Changed:

- 2.155.0: new quest; the Suqah and Me are in combatFoes.json.

Evidence:

- OSRS Wiki Lunar Diplomacy quick guide, Suqah and Me infoboxes, read 2026-11-20.

## S9-82 Temple of Ikov

**Retain.** Temple of Ikov: shoot the level 84 Fire Warrior of Lesarkus with ice arrows from a yew shortbow, then kill Lucien (level 14) wearing the Armadyl pendant.

Quest stage lines: 2.5, 3.1, 4.0.

Assumptions:

- Only ice arrows hurt the Fire Warrior, so the estimate shoots them from a yew shortbow at the Ranged level (fightMechanics.json ammo).
- Ten lobsters cover the Fire Warrior's magic; Lucien is weak.

Problems:

- The skeletons and lesser demons on the way to the shiny key are passed, not fought.

Alternatives:

- Darts or throwing knives also hurt the Fire Warrior while ice arrows are equipped (OSRS Wiki).

Changed:

- 2.156.0: new quest; the ice arrows and yew shortbow are in rangedGear.json, and the ammo mechanic makes the fight that bow and arrow.

Evidence:

- OSRS Wiki Fire Warrior of Lesarkus, Ice arrows, Lucien infoboxes and the Temple of Ikov quick guide, read 2026-11-20.

## S9-83 Zogre Flesh Eaters

**Retain.** Zogre Flesh Eaters: kill Slash Bash (level 111, 100 hitpoints, max hit 13) with bronze brutal arrows from the ogre bow.

Quest stage lines: 1.1, 4.1, 4.2, 8.4.

Assumptions:

- Only brutal arrows hurt Slash Bash fully, so the estimate shoots bronze brutals from the ogre bow (fightMechanics.json ammo).
- Ten lobsters cover his ranged and crush hits.

Problems:

- His hits inflict disease, which drains stats; the estimate does not count it.

Alternatives:

- Crumble Undead deals half damage; a safespot with Protect from Missiles negates his damage (OSRS Wiki).

Changed:

- 2.156.0: new quest; the ogre bow and bronze brutal are in rangedGear.json.

Evidence:

- OSRS Wiki Slash Bash, Bronze brutal and the Zogre Flesh Eaters quick guide, read 2026-11-20.

## S9-84 Family Crest

**Retain.** Family Crest: kill Chronozon (level 170, 60 hitpoints, max hit 18) in the Wilderness, hitting him with all four elemental Blast spells.

Quest stage lines: 2.1, 2.6.

Assumptions:

- Chronozon is safespotted, so the estimate casts Fire Blast from a spot he cannot reach and takes no damage (fightMechanics.json safespot).
- The Air, Water and Earth Blast casts are one cast each, paid by the runes the step lists.

Problems:

- The fight is in level 13 Wilderness; player killers are not modelled.

Alternatives:

- Melee or Ranged with good gear and food, finishing with the four Blast spells (OSRS Wiki).

Changed:

- 2.157.0: new quest; Chronozon and his safespot are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki Chronozon (level 170, 60 hitpoints, max hit 18) and the Family Crest quick guide, read 2026-11-20.

## S9-85 One Small Favour

**Retain.** One Small Favour: kill 3 dwarf gang members (levels 44 to 49, max hit 4 to 7) for Hammerspike, then the Slagilith (level 92, 60 hitpoints, max hit 13) with a pickaxe.

Quest stage lines: 0.28, 1.5, 1.7, 1.20.

Assumptions:

- Only pickaxes hurt the Slagilith fully, so the estimate fights it with an adamant pickaxe (fightMechanics.json weapon).
- The gang members are fought one at a time, as each appears after the last kill.

Problems:

- Other weapons deal reduced damage to the Slagilith; the estimate does not price a fight without a pickaxe.

Alternatives:

- Crumble Undead or other magic on the Slagilith; any style on the gang members (OSRS Wiki).

Changed:

- 2.157.0: new quest; the Slagilith and the gang members are in combatFoes.json.

Evidence:

- OSRS Wiki Slagilith (level 92, max hit 13), Dwarf gang member (levels 44, 48 and 49) and the One Small Favour quick guide, read 2026-11-20.

## S9-86 Another Slice of H.A.M.

**Retain.** Another Slice of H.A.M.: shoot the H.A.M. Archer and Mage (level 30, max hit 4) on the tower with the crossbow, then kill Sigmund (level 64, 70 hitpoints, max hit 6) after draining his prayer with the ancient mace special.

Quest stage lines: 3.2, 4.10, 4.11, 4.12.

Assumptions:

- Melee cannot reach the Archer and Mage, so the estimate shoots bronze bolts from the crossbow the quest leaves upstairs (fightMechanics.json ammo).
- Ten lobsters cover the hits taken.

Problems:

- The Sigmund page has two monster infoboxes and combatFoes.json reads only the first, the level 50 Death to the Dorgeshuun version (60 hitpoints, max hit 5). The estimate for this fight is a little low.
- His protection prayers are not modelled; the route drains them with the ancient mace special.

Alternatives:

- Ranged or Magic against Sigmund once his prayer is off (OSRS Wiki).

Changed:

- 2.157.0: new quest; the crossbow and bronze bolts are in rangedGear.json.

Evidence:

- OSRS Wiki Sigmund (second infobox: level 64, 70 hitpoints, max hit 6), H.A.M. Archer and H.A.M. Mage (level 30) and the Another Slice of H.A.M. quick guide, read 2026-11-20.

## S9-88 Mourning's End Part I

**Retain.** Mourning's End Part I: kill a mourner (level 11, 19 hitpoints, max hit 2) in the Arandar pass for the mourner gear.

Quest stage lines: 0.3.

Assumptions:

- The mourner in the pass is the level 11 version (combatFoes.json, wiki infobox), the first of the two the estimate reads.

Alternatives:

- Ranged or Magic from range; the mourner is not aggressive (OSRS Wiki).

Changed:

- 2.190.0: new quest; the level 11 mourner is in combatFoes.json and three trout are a required item.

Evidence:

- OSRS Wiki Mourner (level 11, max hit 2) and the Mourning's End Part I quick guide, read 2026-12-03.

## S9-89 Royal Trouble

**Retain.** Royal Trouble: kill the Giant Sea Snake (level 149, 100 hitpoints, max hit 14 plus poison) under Etceteria.

Quest stage lines: 0.7, 1.20, 2.1.

Assumptions:

- Fought up close: at a distance it only uses ranged attacks (Quest Helper). The estimate reads its wiki stats and the lobsters on the step.

Problems:

- Its poison (9 a hit, OSRS Wiki) is not part of the estimate, so the step carries an antipoison.

Alternatives:

- Ranged with black d'hide and a magic shortbow (i) at about level 70 Ranged, as the Wiki suggests.

Changed:

- 2.190.0: new quest; the snake is in combatFoes.json, ten lobsters and an antipoison are required items.

Evidence:

- OSRS Wiki Giant Sea Snake (level 149, max hit 14) and Royal Trouble (poison hits 9, antipoison strongly recommended), read 2026-12-03.

## S9-90 Land of the Goblins

**Retain.** Land of the Goblins: defeat the five goblin priests one after another: Snothead (32), Snailfeet (56), Mosschin (88), Redeyes (121) and Strongbones (184, max hit 18).

Quest stage lines: 4.0.

Assumptions:

- Each priest is estimated from its wiki infobox (combatFoes.json); Mosschin and Redeyes only cast from a distance, where Protect from Magic blocks them (fightMechanics.json).
- Strongbones attacks with Magic, Melee and Ranged; under Protect from Magic in strong armour, as the Wiki advises, his other attacks roll against the weakest melee defence (fightMechanics.json prayer.leaves).
- Snailfeet, Mosschin and Redeyes have the plain Wiki attack style Melee, so they roll against the weakest of the stab, slash and crush defences.

Problems:

- Redeyes and Strongbones lower your Attack, Strength and Defence, and Strongbones spawns level 29 Skoblins; neither is part of the estimate.

Alternatives:

- Ranged or Magic from range with Protect from Magic against the casters (OSRS Wiki Land of the Goblins).

Changed:

- 2.191.0: new quest; the five priests are in combatFoes.json and ten lobsters are a required item.

Evidence:

- OSRS Wiki Snothead, Snailfeet, Mosschin, Redeyes and Strongbones infoboxes and the Land of the Goblins quick guide, read 2026-12-03.

## S9-91 Defender of Varrock

**Retain.** Defender of Varrock: kill at least six armoured zombies (level 82, max hit 8) in Zemouregal's base and Chaos Golems (level 70) in Camdozaal for a chaos core.

Quest stage lines: 0.11, 0.14.

Assumptions:

- The estimate reads the melee version of the armoured zombie and the Golem version of the Chaos Golem (combatFoes.json, wiki infoboxes).

Problems:

- The base is multicombat and the zombies are aggressive; a chaos core drops 2 times in 15, so several golems are usually fought. Neither count is in the estimate.

Alternatives:

- Protect from Melee and a Salve amulet, as the Wiki recommends at Combat 65.

Changed:

- 2.191.0: new quest; the zombies and golems are in combatFoes.json and ten lobsters are a required item.

Evidence:

- OSRS Wiki Armoured zombie (Zemouregal's Base), Chaos Golem and Defender of Varrock, read 2026-12-03.

## S9-92 Rum Deal

**Retain.** Rum Deal: kill the Evil spirit (level 150, max hit 28) from a safespot in the brewery and a fever spider (level 49) in the basement.

Quest stage lines: 1.3, 4.3, 5.2.

Assumptions:

- The Evil spirit attacks only with melee and is safespotted behind crates; the estimate casts Wind Blast against its 30% wind weakness (fightMechanics.json).
- The step carries a Staff of air and 30 Death runes, which pay for the Wind Blast casts.

Problems:

- The fever spider gives disease without slayer gloves (max hit 12 then); the estimate uses the gloved max hit of 4.

Alternatives:

- Protect from Melee against the spirit, which the Prayer 47 requirement covers.

Changed:

- 2.191.0: new quest; the spirit and the spider are in combatFoes.json, five lobsters are a required item.

Evidence:

- OSRS Wiki Evil spirit (level 150, max hit 28, wind weakness 30%), Fever spider and Rum Deal, read 2026-12-03.

## S9-94 Swan Song

**Retain.** Swan Song: kill eleven sea trolls at the Piscatoris Fishing Colony (levels 65, 87, 101 and eight of 79), then the Sea Troll Queen (level 170).

Quest stage lines: 2.1, 5.0, 5.1.

Assumptions:

- Each foe is estimated from its wiki infobox (combatFoes.json); the Queen's melee is modelled, her magic is listed as an uncovered attack, so the food is a lower bound.

Problems:

- The Sea Troll Queen drains Prayer; the estimate does not count it, and the Wiki recommends prayer potions.

Alternatives:

- Ranged or Magic safespots exist for the Queen, but the Wiki calls them not advisable.

Changed:

- 2.192.0: new quest; the trolls and the Queen are in combatFoes.json, ten lobsters are a required item.

Evidence:

- OSRS Wiki Sea troll and Sea Troll Queen infoboxes and Swan Song, read 2026-12-03.

## S9-95 Cabin Fever

**Retain.** Cabin Fever: level 57 pirates attack you on Bill Teach's ship and the enemy ship while you plunder, repair and fire the cannon.

Assumptions:

- The pirates are estimated from the Cabin Fever version of the Pirate infobox (combatFoes.json); climbing the net on the main mast escapes them for a moment (OSRS Wiki).

Changed:

- 2.192.0: new quest; the Cabin Fever pirate is in combatFoes.json, five lobsters are a required item.

Evidence:

- OSRS Wiki Pirate (Cabin Fever version: level 57, max hit 6, 52 Hitpoints) and Cabin Fever, read 2026-12-03.

## S9-98 Mourning's End Part II

**Retain.** Mourning's End Part II: aggressive level 73 shadows attack you through the Temple of Light puzzle; the quest needs no kill.

Assumptions:

- The shadows have 15 Hitpoints and die quickly; Protect from Melee (43 Prayer) or food covers their crush hits while you move pillars and mirrors.

Alternatives:

- The Wiki recommends combat 65+; Protect from Melee alone stops the hits when Prayer is high enough.

Changed:

- 2.193.0: new quest; the Temple of Light shadow is in combatFoes.json, ten lobsters are a required item.

Evidence:

- OSRS Wiki Shadow (Temple of Light) (level 73, max hit 13, crush, aggressive, 15 Hitpoints) and Mourning's End Part II, read 2026-12-03.

## S9-99 Shadows of Custodia

**Retain.** Shadows of Custodia: kill three level 93 strange creatures that attack together in the Stalker Den to rescue Antos.

Quest stage lines: 0.16.

Assumptions:

- Each creature has 100 Hitpoints and hits up to 6 with crush and bleed; Protect from Melee blocks almost all of it, and ten lobsters cover the fight without it.

Alternatives:

- The Wiki recommends combat 60 and Protect from Melee; standing still slows the bleed.

Changed:

- 2.194.0: new quest; the strange creature is in combatFoes.json, ten lobsters are a required item.

Evidence:

- OSRS Wiki Strange creature (Shadows of Custodia) (level 93, max hit 6, crush and bleed, aggressive, 100 Hitpoints) and Shadows of Custodia, read 2026-12-03.

## S9-100 The Great Brain Robbery

**Retain.** The Great Brain Robbery: kill four level 57 Sorebones on Harmony and the level 190 Barrelchest in the church, each from a safespot with Wind Blast.

Quest stage lines: 3.5, 3.7, 4.0.

Assumptions:

- The Barrelchest cannot hit a player in its safespot by the church door and has no magic defence; the Sorebones are safespotted too, so the step carries a staff of air and 100 death runes.

Alternatives:

- Melee with Protect from Melee works, but the Barrelchest disables prayers in melee range and drains Prayer and stats.

Changed:

- 2.194.0: new quest; Barrelchest and Sorebones are in combatFoes.json and fightMechanics.json with a Wind Blast safespot.

Evidence:

- OSRS Wiki Barrelchest (level 190, 134 Hitpoints, max hit 35, magic defence 0, safespot strategy), Sorebones (level 57, max hit 6, 52 Hitpoints) and The Great Brain Robbery, read 2026-12-03.

## S9-101 The Slug Menace

**Retain.** The Slug Menace: kill the level 62 Slug Prince behind the imposing door; only melee can hurt it.

Quest stage lines: 3.3.

Assumptions:

- The Slug Prince has 70 Hitpoints and hits up to 6 with crush; five lobsters cover the fight.

Alternatives:

- The Wiki recommends combat 35.

Changed:

- 2.194.0: new quest; the Slug Prince is in combatFoes.json, five lobsters are a required item.

Evidence:

- OSRS Wiki Slug Prince (level 62, max hit 6, crush, 70 Hitpoints, aggressive) and The Slug Menace, read 2026-12-03.

## S9-103 Beneath Cursed Sands

**Retain.** Beneath Cursed Sands: kill the level 174 Head Menaphite Guard, the level 119 Scarab Mage, the level 379 Champion of Scabaras and the level 351 Menaphite Akh.

Quest stage lines: 0.6, 1.10, 1.12, 3.0, 3.2, 4.8, 5.1.

Assumptions:

- The Wiki gives no melee max hit for the Menaphite Akh, so it is 22 from her Strength 150 and bonus +24 by the Wiki NPC formula. As the Wiki advises, the Champion of Scabaras is shot from a distance with Protect from Magic on, and Protect from Melee blocks the Akh (fightMechanics.json); her lightning is dodged and her shadow is not counted.

Alternatives:

- With Ranged 50 to 60 the Champion is shot with a Magic shortbow and Rune arrows.

Changed:

- 2.195.0: new quest; the four foes are in combatFoes.json, and the Akh's melee max hit is derived.

Evidence:

- OSRS Wiki Head Menaphite Guard (level 174, 180 Hitpoints, max hit 16), Scarab Mage (level 119, 120 Hitpoints, max hit 16), Champion of Scabaras (level 379, 600 Hitpoints, max hit 24), Menaphite Akh (level 351, 480 Hitpoints, Strength 150, +24) and Beneath Cursed Sands, read 2026-12-03.

## S9-104 My Arm's Big Adventure

**Retain.** My Arm's Big Adventure: kill the level 75 Baby Roc and then the level 172 Giant Roc on the Troll Stronghold roof.

Quest stage lines: 3.0, 3.5.

Assumptions:

- The Giant Roc has no melee defence and hits up to 14 with melee and 20 with its boulders; Protect from Missiles and dodging the boulders cut the ranged hits.

Alternatives:

- Magic works too: both Rocs are weak to air spells.

Changed:

- 2.195.0: new quest; both Rocs are in combatFoes.json.

Evidence:

- OSRS Wiki Baby Roc (level 75, 50 Hitpoints, max hit 8), Giant Roc (level 172, 250 Hitpoints, max hit 14 melee and 20 ranged) and My Arm's Big Adventure, read 2026-12-03.

## S9-106 Recipe for Disaster/Freeing Sir Amik Varze

**Retain.** Freeing Sir Amik Varze: kill the level 159 Evil Chicken in Zanaris and the level 227 black dragon in its lair.

Quest stage lines: 0.6, 0.7.

Assumptions:

- The Evil Chicken only casts, so Protect from Magic blocks it; the black dragon breathes up to 50, cut to at most 10 behind the anti-dragon shield the step carries (fightMechanics.json).

Alternatives:

- Melee works behind the anti-dragon shield, but at level 86 in rune armour it needs about 57 lobsters.

Changed:

- 2.196.0: new quest; both foes are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki Evil Chicken (level 159, 120 Hitpoints, magic max hit 21), Black dragon (level 227, 190 Hitpoints, max hit 21, dragonfire 50), Dragonfire and Freeing Sir Amik Varze, read 2026-12-04.

## S9-107 Horror from the Deep

**Retain.** Horror from the Deep: kill the level 100 Dagannoth, then the level 100 Dagannoth Mother, who takes only the attack her colour names.

Quest stage lines: 0.9.

Assumptions:

- Earth Bolt kills the first dagannoth from a corner it cannot reach. The four bolts hurt the Mother in 4 of her 6 colours, from behind the stalagmites with Protect from Missiles (fightMechanics.json).

Alternatives:

- A bow and a melee weapon also hurt her in green and orange.

Changed:

- 2.196.0: new quest; both dagannoths are in combatFoes.json.
- 2.311.0: fought with bolt spells from the safespots, not with one melee weapon.

Evidence:

- OSRS Wiki Dagannoth mother (level 100, 120 Hitpoints, max hit 9 melee and 12x2 ranged, six colours every 18 seconds) and Horror from the Deep, read 2026-12-04.
- OSRS Wiki Horror from the Deep: with a safespot and Protect from Missiles all damage can be negated, and spells are the most effective source of damage; read 2026-12-27.

## S9-108 Darkness of Hallowvale

**Retain.** Darkness of Hallowvale: survive five attacks from the level 169 Vanstrom Klause while sketching Castle Drakan; he cannot be killed.

Quest stage lines: 5.23.

Assumptions:

- Protect from Melee avoids his five attacks (fightMechanics.json withstand and prayer).

Alternatives:

- Without the prayer, food covers five hits of up to 16.

Changed:

- 2.196.0: new quest; Vanstrom Klause is in combatFoes.json.

Evidence:

- OSRS Wiki Vanstrom Klause (level 169, max hit 16, 8-tick attacks) and Darkness of Hallowvale, read 2026-12-04.

## S9-109 Spirits of the Elid

**Retain.** Spirits of the Elid: kill the level 75 White, Grey and Black golems, each with a weapon of its weak style.

Quest stage lines: 1.5, 1.7, 1.9.

Assumptions:

- Each golem has 300 defence except against its weak style, so the estimate fights it with the step's iron dagger, scimitar or warhammer (fightMechanics.json weapon).

Alternatives:

- A spear, hasta or bladed staff has all three styles in one weapon.

Changed:

- 2.197.0: new quest; the golems are in combatFoes.json.

Evidence:

- OSRS Wiki White, Grey and Black golem (level 75, 80 Hitpoints, max hit 4) and Spirits of the Elid, read 2026-12-05.

## S9-110 A Soul's Bane

**Retain.** A Soul's Bane: fill the rage meter on angry unicorns with the anger sword, then kill 5 fear reapers, the real confusion beast 6 times, 5 hopeless creatures 3 times each and Tolna's three heads.

Quest stage lines: 1.0, 1.1, 2.1, 3.0, 4.0, 4.1, 5.0.

Assumptions:

- The anger sword deals 10 times damage to unicorns; the kill counts follow the Wiki (fightMechanics.json kills), and Tolna's three heads are fought at once (company).

Alternatives:

- Ranged or Magic keeps away from the confusion beasts' poisonous melee.

Changed:

- 2.197.0: new quest; every room's foes are in combatFoes.json.

Evidence:

- OSRS Wiki A Soul's Bane and the angry unicorn, fear reaper, confusion beast, hopeless creature and Tolna infoboxes (max hit 5 each), read 2026-12-05.

## S9-111 The Fremennik Isles

**Retain.** The Fremennik Isles: kill 10 ice trolls in a multicombat cave, then the level 122 Ice Troll King under Protect from Magic.

Quest stage lines: 5.0, 5.3, 5.5.

Assumptions:

- The estimate fights 10 female trolls under Protect from Melee, which stops the males' and runts' crush; their Ranged still hits, and the honour guards' help is not counted (fightMechanics.json kills); Protect from Magic blocks the King's magic and his melee still hits (prayer leaves melee).

Alternatives:

- Fire spells hit the King's elemental weakness, though his magic defence is high.

Changed:

- 2.197.0: new quest; both foes are in combatFoes.json and fightMechanics.json.
- 2.201.1: the 10 kills are fought under Protect from Melee (Wiki quick guide), so the route no longer trains Attack, Strength and Defence to 97-98 for them.

Evidence:

- OSRS Wiki Ice troll male (level 82, max hit 17), Ice troll female (level 82, Ranged max hit 6), the quick guide (Protect from Melee in the cave), Ice Troll King (level 122, 150 Hitpoints, max hit 21) and The Fremennik Isles, read 2026-12-05.

## S9-112 Rag and Bone Man I

**Retain.** Rag and Bone Man I: kill a giant rat, a unicorn, a grizzly bear, a ram, a goblin, a big frog, a monkey and a giant bat for their bones.

Quest stage lines: 2.1, 2.3, 2.4, 2.5, 2.6, 2.7, 2.10, 2.11.

Assumptions:

- Each animal is fought once for its bone; the giant bat (level 27, max hit 3) is the hardest.

Alternatives:

- Ranged or magic kill every animal as well; none is immune to a style.

Changed:

- 2.198.0: new quest; all eight foes are in combatFoes.json.

Evidence:

- OSRS Wiki Giant rat (level 3), Unicorn (15), Grizzly bear (21), Ram (2), Goblin (2), Big frog (10), Monkey (monster) (3), Giant bat (27) and Rag and Bone Man I, read 2026-12-05.

## S9-113 Between a Rock...

**Retain.** Between a Rock...: kill level 14 scorpions for a book page, then the Arzinian Avatar, which 15 gold ore in the inventory holds at level 75.

Quest stage lines: 5.0, 5.6.

Assumptions:

- The step mines 15 gold ore, so the Avatar is level 75 (fightMechanics.json version). Its form follows the highest combat stat; the estimate takes the Ranging form, the hardest hitter.

Alternatives:

- With 6 to 14 gold ore the Avatar stays level 125 (100 Hitpoints, max hit 17).

Changed:

- 2.198.0: new quest; both foes are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki Scorpion (level 14, max hit 2), Arzinian Avatar of Ranging (level 75, 70 Hitpoints, max hit 9) and Between a Rock..., read 2026-12-05.

## S9-114 Twilight's Promise

**Retain.** Twilight's Promise: spar with Mezan, the level 81 Knight of Varlamore who prays against the style in use every four attacks, then defeat 8 level 34 cultists.

Quest stage lines: 2.5.

Assumptions:

- The route's main style hurts the knight for half of the attacks (fightMechanics.json hurtShare 0.5); the shortbow breaks his prayer and its hits are not counted. The cultists are fought one after another (kills 8).

Alternatives:

- A poisoned weapon also beats the knight's prayer, more slowly (OSRS Wiki).

Changed:

- 2.198.0: new quest; both foes are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki Knight of Varlamore (Twilight's Promise) (level 81, 100 Hitpoints, max hit 8), Cultist (level 34, max hit 4) and Twilight's Promise, read 2026-12-05.

## S9-115 Meat and Greet

**Retain.** Meat and Greet: kill the Dire Wolf Alpha in the Wolf Den, then beat the level 193 Minotaur in the Fortis Colosseum, both under Protect from Melee.

Quest stage lines: 0.4, 0.11.

Assumptions:

- Protect from Melee blocks both bosses' main attacks (fightMechanics.json prayer); the Alpha's pups and the Minotaur's magic attack after Moo! still hit.

Alternatives:

- The Wiki safespots the Alpha behind the stalagmites with Ranged or Magic.

Changed:

- 2.199.0: new quest; both foes are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki Dire Wolf Alpha (level 113, 100 Hitpoints, max hit 12), Minotaur (Meat and Greet) (level 193, 240 Hitpoints, max hit 14) and Meat and Greet, read 2026-12-05.

## S9-116 The Heart of Darkness

**Retain.** The Heart of Darkness: survive four waves of Emissary Brawlers and Conjurers, defeat Prince Itzla (level 167), then Amoxliatl (quest version, level 226).

Quest stage lines: 2.0, 4.0, 6.3, 7.0.

Assumptions:

- The estimate fights 12 level 86 brawlers and 4 conjurers (fightMechanics.json kills), Prince Itzla under Protect from Melee and the 400-Hitpoint quest Amoxliatl under Protect from Magic; her ice spikes and the prince's help are not counted.

Alternatives:

- Prince Itzla fights beside you in the second trial, so the real wave fight is shorter.

Changed:

- 2.199.0: new quest; all four foes are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki Emissary Brawler (levels 74 and 86), Emissary Conjurer (71), Prince Itzla Arkan (167, 250 Hitpoints, max hit 12), Amoxliatl (quest version 226, 400 Hitpoints, max hit 16) and The Heart of Darkness, read 2026-12-05.

## S9-117 Rag and Bone Man II

**Retain.** Rag and Bone Man II: kill one of each of 27 monsters across Gielinor for its bone, plus the Taverley Dungeon jailer for the key to the baby blue dragons.

Quest stage lines: 1.1, 1.2.

Assumptions:

- Each monster is fought once; the hardest are the level 88 werewolf and dagannoth, the level 86 fire giant and the level 69 mountain troll. The wolf is the first Wiki version (level 11); the Feldip Hills wolves are stronger but are one kill.

Alternatives:

- Brutal arrows or Crumble Undead kill the zogre faster; the mirror shield is needed only against the basilisk.

Changed:

- 2.200.0: new quest; all 28 foes are in combatFoes.json.

Evidence:

- OSRS Wiki pages of each foe and Rag and Bone Man II, read 2026-12-06.

## S9-118 Cold War

**Retain.** Cold War: kill an icelord in the penguins' war room to get out.

Quest stage lines: 7.1, 9.0.

Assumptions:

- One kill is planned; Quest Helper says up to 3 may be needed before the west door opens.

Changed:

- 2.201.0: new quest; the icelord is in combatFoes.json.

Evidence:

- OSRS Wiki Icelord (level 51, 60 Hitpoints, max hit 5) and Cold War, read 2026-12-06.

## S9-119 Grim Tales

**Retain.** Grim Tales: kill Glod, the level 138 cloud giant above the beanstalk.

Quest stage lines: 3.3.

Assumptions:

- Glod turns prayers off, so the estimate fights him without one; his healing below 75 Hitpoints is not counted.

Alternatives:

- The Wiki advises Magic from the edge of the arena, where his bellow cannot push the player away.

Changed:

- 2.201.0: new quest; Glod is in combatFoes.json.

Evidence:

- OSRS Wiki Glod (level 138, 160 Hitpoints, max hit 25) and Grim Tales, read 2026-12-06.

## S9-120 Making Friends with My Arm

**Retain.** Making Friends with My Arm: kill Don't Know What, then Mother once the Fire of Domination is out.

Quest stage lines: 3.5, 3.6.

Assumptions:

- Both are fought under Protect from Missiles (fightMechanics.json); their crush attacks still hit. Mother's stun and prayer drain are not counted.

Changed:

- 2.201.0: new quest; both foes are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki Don't Know What (level 163, 220 Hitpoints, max hit 10), Mother (level 198, 235 Hitpoints, max hit 16) and the quick guide, read 2026-12-06.

## S9-121 Desert Treasure I

**Retain.** Desert Treasure I: kill Fareed, both forms of Damis, Dessous, 5 ice trolls and Kamil for the four diamonds.

Quest stage lines: 1.3, 2.5, 3.2, 3.4, 4.0, 4.3, 4.5, 4.7.

Assumptions:

- Dessous, Kamil and Fareed are fought under Protect from Melee, which leaves their weak Magic; Damis's two forms (melee only) and the five level 124 ice trolls are fought under it too, as the Wiki advises. Damis's prayer drain, the bat safespot and the stranger's poison are not counted.

Alternatives:

- Water spells hurt Fareed without ice gloves; fire spells suit Kamil and the ice around the trolls.

Changed:

- 2.202.0: new quest; all five foes are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki Dessous (139, 200 Hitpoints, max hit 19), Kamil (154, 130, 23), Fareed (167, 130, 37), Damis (103 and 174), Ice troll (120-124) and the Desert Treasure I quick guide, read 2026-12-06.

## S9-122 The Curse of Arrav

**Retain.** The Curse of Arrav: kill the Golem guard in the Uzer tomb, then Arrav in Zemouregal's base.

Quest stage lines: 0.6, 2.10.

Assumptions:

- Both are fought under Protect from Melee, which blocks their crush. The golem's slam, Arrav's axe throw and the zombies' venom pools are avoided by moving and are not counted.

Changed:

- 2.202.0: new quest; both foes are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki Golem guard (level 141, 150 Hitpoints, max hit 18), Arrav (level 339, 600 Hitpoints, max hit 30) and The Curse of Arrav quick guide, read 2026-12-06.

## S9-123 Recipe for Disaster/Freeing King Awowogei

**Retain.** Recipe for Disaster/Freeing King Awowogei: a Big Snake on Crash Island, and one Monkey Guard, monkey archer and zombie monkey for greegree bones.

Assumptions:

- One of each is killed: the snake for its corpse, the others for the bones Zooknock makes greegrees from. Extra snakes in case the meal burns are not counted.

Alternatives:

- Ranged or Magic suits the Monkey Guard; the quick guide recommends both.

Changed:

- 2.203.0: new quest; all four foes are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki Big Snake, Monkey Guard, Monkey Archer, Monkey Zombie and the Freeing King Awowogei quick guide, read 2026-12-06.

## S9-124 Recipe for Disaster/Defeating the Culinaromancer

**Retain.** Recipe for Disaster/Defeating the Culinaromancer: six bosses through the Lumbridge Castle portal, without prayer.

Assumptions:

- Each boss is its own trip (the player can leave to re-gear), and no prayer works there. The Gelatinnoth Mother is fought with bolt spells in 4 of her 6 colours (fightMechanics.json); Karamel's stat drain and Flambeed's weapon drop (ice gloves stop it) are not counted.

Alternatives:

- Water spells on Flambeed shorten that fight.

Changed:

- 2.203.0: new quest; all six bosses are in combatFoes.json and fightMechanics.json.
- 2.311.0: the Gelatinnoth Mother is fought with bolt spells, and she and Karamel hit twice an attack.

Evidence:

- OSRS Wiki Agrith-Na-Na, Flambeed, Karamel, Dessourt, Gelatinnoth Mother and Culinaromancer, and Quest Helper's Defeating the Culinaromancer, read 2026-12-06.

## S9-125 Ratcatchers

**Retain.** Ratcatchers: your cat fights the King rat (10 Hitpoints, max hit 1) and retreats at 1 Hitpoint; the player only feeds it fish through the hole in the wall.

Quest stage lines: 2.8.

Evidence:

- OSRS Wiki Ratcatchers and its quick guide, read 2026-12-07: the King rat has 10 Hitpoints and hits 1 at most, and the cat retreats at 1 Hitpoint.

## S9-126 A Ruff Situation

**Retain.** A Ruff Situation: two outlaws by the gap in the wall north of the Cooks' Guild.

Quest stage lines: 0.11.

Assumptions:

- Both outlaws are fought one after the other (20 and 13 Hitpoints, max hit 3).

Changed:

- 2.205.0: new quest; both outlaw versions are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki A Ruff Situation, its quick guide and Outlaw (A Ruff Situation), read 2026-12-08.

## S9-129 Perilous Moons

**Retain.** Perilous Moons: the sulphur nagua, then the Blue, Blood and Eclipse Moons in their own chambers.

Quest stage lines: 0.1.

Assumptions:

- Protect from Melee negates the nagua's damage; the moons hit through prayers, so each moon is its own trip with food from the bank.
- Each moon attack is a chain of up to three hits (4, 8, 20) that ends at the first miss; the camp's moonlight potions boost Attack, Strength and Defence by 10% + 3; a moon weak to another hit type gets its own weapon, swapped in for its fight. The Eclipse Moon's flat armour is not counted.

Changed:

- 2.208.0: new quest; chain hits, camp potion boost and a spare weapon per moon are fight mechanics.

Evidence:

- OSRS Wiki Perilous Moons, its quick guide, Sulphur Nagua (Perilous Moons), Blue Moon, Moons of Peril/Strategies and Moonlight potion, read 2026-12-16.

## S9-131 A Taste of Hope

**Retain.** A Taste of Hope: the abomination, then Ranis Drakan with the Ivandis flail.

Quest stage lines: 2.15, 4.1.

Assumptions:

- Vertida kills the abomination while the player hides behind the brick wall, so that fight needs nothing. Ranis is fought with the Ivandis flail (+20% damage against vampyres). He never moves in his first two phases, so you stay out of melee reach and Protect from Magic halves his hits. The four vyrewatch he summons are fought first with the same flail. His blood bombs and charged explosion are dodged by moving.

Alternatives:

- The abomination can also be safespotted from the hallway with Water Blast; Protect from Melee stops Ranis in his last quarter (max hit 6).

Changed:

- 2.214.0: new quest; Ranis Drakan and Vyrewatch are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki A Taste of Hope (rev 15365042), its quick guide, Ranis Drakan (rev 15403543) and Ivandis flail (rev 15403675), read 2026-12-16.

## S9-132 The Path of Glouphrie

**Retain.** The Path of Glouphrie: the evil creature, then three Warped Terrorbirds in the Poison Waste Dungeon.

Quest stage lines: 0.18, 1.11.

Assumptions:

- The evil creature has 1 Hitpoint. The three level 138 terrorbirds are fought one at a time behind the pillars with the crystal chime carried; they swap to the style you are not praying against, so no prayer is counted.

Alternatives:

- Earmuffs or a Slayer helmet with Protect from Missiles stop the level 96 terrorbirds on the way through the dungeon.

Changed:

- 2.216.0: new quest; Warped Terrorbird and Evil Creature are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki The Path of Glouphrie (rev 15374620), its quick guide (rev 15172868) and Warped terrorbird (rev 15416367), read 2026-12-17.

## S9-133 A Shell of a Friend

**Retain.** A Shell of a Friend: the leech attacking the juvenile snail, then SnelmLover500 by the snail's shelter.

Quest stage lines: 0.1, 0.9.

Assumptions:

- Both fights are on the snail's island west of fairy ring ALQ; the aggressive feral vampyres nearby are walked past, not fought.

Changed:

- 2.217.0: new quest; Leech (A Shell of a Friend) and SnelmLover500 are in combatFoes.json.

Evidence:

- OSRS Wiki A Shell of a Friend (rev 15418709), Leech (A Shell of a Friend) (rev 15407125) and SnelmLover500 (rev 15407130), read 2026-12-17.

## S9-134 Rag and Bone Man III

**Retain.** Rag and Bone Man III: the Ancient Banshee in the asylum, then the Skeletal Horror in its basement.

Assumptions:

- The Skeletal Horror is fought under Protect from Melee, which negates its melee and hands; its occasional magic attack is counted at the full max hit of 22. The Ancient Banshee hits up to 7 and is counted without prayer. The three level 10 Lost Souls are fought in the dream, where your items are taken, so nothing is prepared for them.

Alternatives:

- The Wiki safespots the banshee in front of the gatestone with a noxious halberd.

Changed:

- 2.219.0: new quest; Ancient Banshee and Skeletal Horror are in combatFoes.json, the horror's prayer in fightMechanics.json.

Evidence:

- OSRS Wiki Rag and Bone Man III (rev 15427619), Skeletal Horror (rev 15415970) and Ancient Banshee (rev 15435141), read 2026-12-17.

## S9-135 Dream Mentor

**Retain.** Dream Mentor: the Inadequacy, the Everlasting, the Untouchable and the Illusive in a row in the dream, without prayer.

Quest stage lines: 0.4, 1.1, 1.5, 2.2.

Assumptions:

- The four fights come in a row with no prayer and no bank, so their food shares one bag. The Everlasting and the Untouchable are fought with Fire Blast from the safespots by the entry book (fightMechanics.json); the Inadequacy and the Illusive in melee, though the Wiki recommends Magic, which hits all four well. Cyrisus's occasional attacks and Vengeance are not counted.

Alternatives:

- Magic for all four fights, which the Wiki recommends (a trident of the seas, Iban Blast or Blood Rush).

Changed:

- 2.220.0: new quest; the four bosses are in combatFoes.json, the safespots in fightMechanics.json.

Evidence:

- OSRS Wiki Dream Mentor (rev 15350904), The Inadequacy (rev 15383114), The Everlasting (rev 15383111), The Untouchable (rev 15424626) and The Illusive (rev 15383113), read 2026-12-17.

## S9-137 A New Leaf

**Retain.** A New Leaf: five chefs and farmers attack together in an instance in the wheat field south of Dishop Dennis's farmhouse.

Quest stage lines: 5.1.

Assumptions:

- All five attack at once with melee, so Protect from Melee negates all damage (fightMechanics.json). Without the prayer the estimate fights them one after another, which undercounts the damage taken. Leaving the instance resets the fight.

Alternatives:

- Food instead of the prayer below Prayer 43, which the Wiki recommends for a low combat level.

Changed:

- 2.245.0: new quest; the five opponents are in combatFoes.json, their prayer in fightMechanics.json.

Evidence:

- OSRS Wiki A New Leaf (rev 15427690), Gardener of Armadyl (rev 15415902), Bandit cactus cultivator (rev 15415868), Fermenter of chaos (rev 15415893), Sir Loin (rev 15415966) and Goblin meat tenderiser (rev 15415912), read 2026-12-20.

## S9-138 A Kingdom Divided

**Retain.** A Kingdom Divided: the Judge of Yama, two assassins, a lizardman brute while searching the eggs, the spirit mage Xamphur and the Barbarian Warlord, each fought alone.

Quest stage lines: 0.7, 0.8, 1.7, 2.5, 2.8, 3.6, 3.9.

Assumptions:

- The Judge of Yama prays against Magic and Ranged, so he is fought with melee; his fire waves are dodged.
- Xamphur is immune to Magic; Protect from Magic greatly reduces his hits by an amount the Wiki does not give, so the estimate counts the prayer as a full block (fightMechanics.json prayer): unprotected, his casts need more food than one bag holds and the route found no setup.
- The lizardman brute does not have to die; the estimate kills it.

Alternatives:

- Ranged against Xamphur, which the Wiki recommends for his high melee defence.

Changed:

- 2.249.0: new quest; the five opponents are in combatFoes.json, the assassins and Xamphur in fightMechanics.json.

Evidence:

- OSRS Wiki A Kingdom Divided (rev 15380978), Judge of Yama (rev 15358766), Assassin (rev 15200268), Lizardman brute (rev 15406827), Xamphur (rev 15402822) and Barbarian Warlord (rev 15351229), read 2026-12-21.

## S9-139 Legends' Quest

**Retain.** Legends' Quest: the three skeletons Ranalph Devere, Irvig Senay and San Tojalon for crystal pieces, then Nezikchened three times.

Quest stage lines: 2.5, 3.0, 3.3, 3.4, 3.5, 3.6, 4.6.

Assumptions:

- Nezikchened drains prayer at the start of each fight, so the estimate fights him three times without Protect from Melee (fightMechanics.json).
- His fire bolt and the dark dagger throw are not counted.

Alternatives:

- Protect from Melee in the final battle once the prayer is restored, as the Wiki advises.

Changed:

- 2.249.0: new quest; the four opponents are in combatFoes.json, Nezikchened's three fights in fightMechanics.json.

Evidence:

- OSRS Wiki Legends' Quest (rev 15385832), Nezikchened (rev 15355335), Ranalph Devere (rev 15366996), Irvig Senay (rev 15215870) and San Tojalon (rev 15276414), read 2026-12-21.

## S9-140 Fairytale II - Cure a Queen

**Retain.** Fairytale II - Cure a Queen: one Gorak on the Gorak plane (fairy ring DIR) for its claw.

Quest stage lines: 1.5.

Assumptions:

- Goraks hit through protection prayers, so the estimate counts every hit unprotected.

Changed:

- 2.249.0: new quest; the Gorak (level 145) is in combatFoes.json.

Evidence:

- OSRS Wiki Fairytale II - Cure a Queen (rev 15372454) and Gorak (rev 15341617), read 2026-12-21.

## S9-141 Knight Waves Training Ground

**Retain.** Knight Waves Training Ground: eight knights one after another, melee only.

Assumptions:

- Prayer, Ranged and Magic do not work in the training ground, so only melee is estimated (fightMechanics.json melee).
- Teleporting out and back resumes at the same knight, so each knight is a trip of its own with its own food (fightMechanics.json trip).
- Each knight lowers a combat stat and disappears if left too long; neither is counted.

Alternatives:

- Hit and run from behind the dummy, which the Wiki gives as a safe method.

Changed:

- 2.250.0: new activity; the eight knights are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki Knight Waves Training Ground (rev 15385972) and the eight knights (revs 15294814 to 15294885), read 2026-12-21.

## S9-142 Lair of Tarn Razorlor

**Retain.** Lair of Tarn Razorlor: Tarn as a mutant, then as a ghost, at the end of his lair.

Quest stage lines: 3.0, 4.0, 4.1, 4.2, 4.4, 5.0, 5.1, 5.3.

Assumptions:

- Both forms have the same stats, so the estimate fights Tarn twice (fightMechanics.json kills 2).
- The lair traps and the undead on the way are not counted.

Alternatives:

- Protect from Melee, which the Wiki recommends at Prayer 43.

Changed:

- 2.250.0: new miniquest; Tarn is in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki Lair of Tarn Razorlor (rev 15422658) and Tarn (rev 15207953), read 2026-12-21.

## S9-145 His Faithful Servants

**Retain.** His Faithful Servants: all six Barrows brothers, then the chest.

Assumptions:

- The Wiki Barrows strategy prays Protect from Magic against Ahrim, Protect from Missiles against Karil and Protect from Melee against the others (fightMechanics.json prayer).
- Verac can hit through prayer, so his hits count unprotected.
- The tunnel monsters and the crypt prayer drain are not counted.

Alternatives:

- Magic against the melee brothers, which the Wiki strategy also gives.

Changed:

- 2.251.0: new miniquest; the six brothers are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki His Faithful Servants (rev 15167680), Barrows/Strategies (rev 15435889) and the six brothers (revs 15199256 to 15412014), read 2026-12-21.

## S9-147 The Final Dawn

**Retain.** The Final Dawn: an Emissary Enforcer, Lucius and Chimalli together, Ennius Tullus, then Augur Metzli.

Quest stage lines: 0.11, 3.0, 3.5, 4.3, 4.4, 4.5, 5.20, 6.1.

Assumptions:

- The Wiki strategies pray Protect from Magic against Lucius, Protect from Melee against Ennius Tullus and Protect from Magic against Augur Metzli (fightMechanics.json prayer).
- Chimalli shoots while Lucius is prayed against, so her hits count unprotected; the Enforcer fight is its own trip.
- Ennius Tullus heals 120 hitpoints once and takes melee only (fightMechanics.json heals, melee).

Alternatives:

- Ranged or Magic against Augur Metzli, which the Wiki strategy also gives.

Changed:

- 2.252.0: new quest; the five foes are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki The Final Dawn (rev 15437928), The Final Dawn/Quick guide (rev 15319387), Emissary Enforcer (rev 15344483), Lucius (rev 15204548), Chimalli (rev 15204547), Ennius Tullus (rev 15200470) and Augur Metzli (rev 15237755), read 2026-12-21.

## S9-148 Hopespear's Will

**Retain.** Hopespear's Will: refight the five Land of the Goblins high priests bare-handed and bury their bones in Yu'biusk.

Assumptions:

- Each priest is fought without weapons, armour or spells, and each can be its own trip (fightMechanics.json bare, trip).
- Against Redeyes and Strongbones the estimate counts one carried super combat potion and the 15% boost prayers (fightMechanics.json boost).
- Strongbones mixes three styles with no Wiki share, so no protection prayer is counted; his skoblins and stat drain are not counted.

Alternatives:

- Piety and Protect from Melee, which the Wiki strategy uses against Strongbones.

Changed:

- 2.252.0: new miniquest; the five priests are in combatFoes.json and fightMechanics.json under their own Hopespear's Will names.

Evidence:

- OSRS Wiki Hopespear's Will (rev 15431271), Snothead (rev 15386977), Snailfeet (rev 15412980), Mosschin (rev 15386979), Redeyes (rev 15386984) and Strongbones (rev 15386980), read 2026-12-21.

## S9-151 The General's Shadow

**Retain.** The General's Shadow: kill Bouncer's ghost in the hidden part of the Goblin Cave; the severed leg distracts it at 0 hitpoints.

Assumptions:

- Prayer cannot be used in the cave, so no protection or boost prayer is counted (fightMechanics.json has no prayer for it).

Alternatives:

- Ranged or Magic from the safespot in the south-east corner, which the Wiki names.

Changed:

- 2.253.0: new miniquest; Bouncer's ghost is in combatFoes.json.

Evidence:

- OSRS Wiki The General's Shadow (rev 15404136), The General's Shadow/Quick guide (rev 15292359), Bouncer (ghost) (rev 15396135), read 2026-12-21.

## S9-152 Mage Arena I

**Retain.** Mage Arena I: beat Kolodion's five forms with Magic only; Protect from Magic blocks every attack, so the fight is the Fire Blast casts.

Quest stage lines: 0.1, 0.2, 0.3.

Assumptions:

- Only the demon form is estimated: the Wiki gives the human, ogre, spider and ghost forms (224 Hitpoints together) no bonuses, so their casts are not counted and the step's 300 Death runes leave a margin for them.
- Protect from Magic stays on for the whole fight and Prayer potions pay for it (fightMechanics.json prayer).

Alternatives:

- Iban Blast or Wave spells, which the Wiki names as faster; the spell data stops at Fire Blast.

Changed:

- 2.253.0: new miniquest; a fight behind a prayer that blocks all of it uses the safespot casts estimate.

Evidence:

- OSRS Wiki Mage Arena I (rev 15397852) and Kolodion (rev 15372805), read 2026-12-21.

## S9-153 The Fremennik Exiles

**Retain.** The Fremennik Exiles: the basilisk youngling, ten monstrous basilisks in the Rellekka market, then Typhor and the Jormungand, each its own trip because Typhor is a checkpoint.

Quest stage lines: 0.3, 4.2, 5.2, 5.4, 5.5, 5.6.

Assumptions:

- Every fight wears V's shield or a mirror shield against the gaze (fightMechanics.json Basilisk gaze, a worn safety rule).
- Typhor picks melee or magic at random, so under Protect from Magic half his attacks hit as melee (prayer leftShare 0.5).
- The Jormungand's split between melee and magic is not on the Wiki, so every attack counts as melee up to 22; his gaze and bind specials are dodged and not counted.

Alternatives:

- Magic or Ranged against the Jormungand, which the Wiki says deals damage more slowly under Protect from Magic.

Changed:

- 2.253.0: new quest; the four foes are in combatFoes.json and fightMechanics.json.

Evidence:

- OSRS Wiki The Fremennik Exiles (rev 15415518), Basilisk Youngling (rev 15438590), Monstrous Basilisk (rev 15200171), Typhor (rev 15425135) and The Jormungand (rev 15215873), read 2026-12-21.

## S9-154 Barbarian Training

**Retain.** Barbarian Training: kill mithril dragons in the Ancient Cavern until one drops chewed bones (3 in 128) for the pyre ship lesson.

Quest stage lines: 3.1, 7.1.

Assumptions:

- The kills come from the supply method ancient-cavern-mithril-dragons-chewed-bones, timed by the combat model. The quest's own fight is cast with Earth Wave from range (the Wiki strategy, and its earth weakness of 50%); Protect from Missiles leaves its 40% magic share up to 18, and the anti-dragon shield keeps dragonfire to 10 (fightMechanics.json).

Alternatives:

- Melee with Protect from Melee, which the Wiki strategy advises only from about 90 combat; Ranged with Protect from Missiles.

Changed:

- 2.254.0: new miniquest; the mithril dragon is in combatFoes.json and fightMechanics.json.
- 2.256.0: cast with Earth Wave instead of melee, which had the route train melee to about 95 for 165 hours first.

Evidence:

- OSRS Wiki Barbarian Training (rev 15422978), Mithril dragon (rev 15437322), Chewed bones (rev 15266247) and Ancient Cavern (rev 15358063), read 2026-12-21.

## S9-155 Mage Arena II

**Retain.** Mage Arena II: Porazdir, Justiciar Zachariah and Derwen, each with its own god spell and staff.

Quest stage lines: 2.0, 2.1, 2.2, 2.4.

Assumptions:

- Each follower is harmed only by its god's spell (up to 20; Charge is not counted), cast in its reach with that god's staff and without the armour that lowers the magic attack bonus. With Protect from Magic the estimate counts half of each max hit, as the Wiki says they still hit up to 20 or more; Porazdir's energy ball and Derwen's healing orbs are not counted (fightMechanics.json).

Alternatives:

- The Wiki recommends Charge at 80 Magic, which raises the god spells to 30 with the god cape worn.

Changed:

- 2.255.0: new miniquest; fights cast with a combat spell in the foe's reach (fightMechanics.json spell) are in fightEstimate.ts.

Evidence:

- OSRS Wiki Mage Arena II (rev 15411195), Porazdir (rev 15441817), Justiciar Zachariah (rev 15398626), Derwen (rev 15317252), Saradomin Strike (rev 15434202), Claws of Guthix (rev 15366111) and Flames of Zamorak (rev 15366096), read 2026-12-22.

## S9-156 Sins of the Father

**Retain.** Sins of the Father: Kroy, three nail beasts, two juvinates, a mutated bloodveld, Damien Leucurte, then Vanstrom Klause with the Blisterwood flail.

Quest stage lines: 0.4, 2.15, 3.10, 5.7, 6.4.

Assumptions:

- The juvinates and Damien are fought with the Ivandis flail (+20% damage against vampyres) and Vanstrom with the Blisterwood flail (+25% damage, +5% accuracy); Efaritay's aid adds 10% damage and 15% accuracy against Damien and Vanstrom. Vanstrom is fought with a super combat potion and Piety: Protect from Magic halves his magic, and the 200 Hitpoints of his second phase are fought with hits that never miss and ignore the prayer. His special attacks and the lightning are dodged by moving, and his healing from magic is not counted. The nail beasts are fought as their three versions in a row (fightMechanics.json).

Alternatives:

- Kroy and the mutated bloodveld can be safespotted with Ranged or Magic, which the Wiki also suggests.

Changed:

- 2.258.0: new quest; the Sins of the Father tab of Vanstrom Klause's Switch infobox is read into combatFoes.json. Gloves, boots, Piety, the second phase and Efaritay's aid joined fightEstimate.ts for it.

Evidence:

- OSRS Wiki Sins of the Father (rev 15414134), Vanstrom Klause (rev 15414358), Blisterwood flail (rev 15403674), Kroy (rev 15344384), Nail beast (rev 15199688), Vampyre Juvinate (rev 15392016), Mutated Bloodveld (rev 15436625) and Damien Leucurte (rev 15374322), read 2026-12-21.

## S9-157 Secrets of the North

**Retain.** Secrets of the North: Evelot, the assassin in the salt mine, then the Strange Creature with a crossbow.

Quest stage lines: 1.0, 1.2, 3.4, 4.0, 4.1.

Assumptions:

- No prayer is counted against Evelot, whose special turns it off, or the assassin, who swaps to the style you do not pray against. He is hurt only in his own smoke, assumed to be half of the fight.
- The Strange Creature's 550 Hitpoints are split between its forms at the Phantom Muspah's 100 and 80 damage. Protection prayers are assumed to let a fifth of its damage through.

Alternatives:

- Magic hits the creature's melee form more often than a crossbow, which the Wiki also suggests.

Changed:

- 2.260.0: new quest; forms that share Hitpoints (fightMechanics.json phases) joined fightEstimate.ts for the Strange Creature.

Evidence:

- OSRS Wiki Secrets of the North (rev 15430818), Evelot, Assassin and Phantom Muspah, read 2026-12-22.

## S9-159 Monkey Madness II

**Retain.** Monkey Madness II: Kruk, Kob and Keef, seven tortured gorillas in the Stronghold, two demonic gorillas, then Glough in three rooms.

Quest stage lines: 4.1, 5.4, 6.3, 6.6, 7.7, 8.2, 8.3, 8.6, 8.7, 9.0, 9.2.

Assumptions:

- The Wiki gives Kob's 28 through Protect from Melee and about half for Glough. Keef uses Kob's half. Kruk's melee is assumed to be half of his attacks, and a quarter of the demonic gorillas' hits to land through late prayer swaps.
- The demonic gorillas pray against the main style half of the time, so a second style shortens the fight. Super combat potion and Piety are used against them and Glough.

Alternatives:

- Kob, Keef and the first two rooms of Glough can be safespotted with Ranged or Magic. Nieve can finish the demonic gorillas while you hide.

Changed:

- 2.260.0: new quest; no new mechanic was needed beside the existing prayer, company and share fields.

Evidence:

- OSRS Wiki Monkey Madness II (rev 15430632), Kruk, Kob, Keef, Tortured gorilla, Demonic gorilla and Glough, read 2026-12-22.

## S9-160 Dragon Slayer II

**Retain.** Dragon Slayer II: a spawn, Robert the Strong with melee, then Vorkath, four groups of dragons and Galvek with a rune crossbow.

Quest stage lines: 0.4, 4.4, 4.6, 8.1, 8.3, 8.4, 12.5, 12.7, 12.9, 13.0.

Assumptions:

- The anti-dragon shield with an antifire potion stops the dragons' fire, and with a super antifire potion Vorkath's and Galvek's. Special attacks the Wiki says to dodge count as dodged.
- The Wiki gives no attack shares: a quarter of Vorkath's attacks and 40% of Galvek's are counted as magic past the prayer. Robert the Strong keeps 85% of his hits through Protect from Missiles.
- The damage of allies is not counted, so the last wave can be shorter than planned.

Alternatives:

- The Wiki also gives melee for Galvek at Attack and Strength 90 or more, and water and earth spells for the dragons.

Changed:

- 2.261.0: new quest; enchanted bolts, bolt defence, the armour of a shot fight and prayers against company joined the fight model.

Evidence:

- OSRS Wiki Dragon Slayer II (rev 15430767), Vorkath, Galvek, Robert the Strong and Ruby bolts (e), read 2026-12-22.

## S9-161 Song of the Elves

**Retain.** Song of the Elves: 21 mourners, 15 knights and paladins, a warrior and an archer, Arianwyn and Essyllt with melee, then the Fragment of Seren with Blood Blitz.

Quest stage lines: 1.3, 2.1, 2.3, 2.5, 6.3, 7.1, 9.2, 11.6, 12.0, 12.1.

Assumptions:

- Protect from Melee stops the mourners, knights and paladins, as the Wiki says. A quarter of Arianwyn's and Essyllt's damage and half of the archer's is assumed to land around the prayers.
- The Fragment's fourth special takes 98% of the Hitpoints once a minute. A quarter of the casts goes to her clones and healing beams, and the beams' healing is assumed to be 100 in all.

Alternatives:

- Any Magic from level 75 works against the Fragment, without the healing of a blood spell. The Wiki also lists a phoenix necklace for her last special.

Changed:

- 2.262.0: new quest; Blood Blitz with its healing, magic prayers and brews at 3 doses to 1 restore dose joined the fight model.

Evidence:

- OSRS Wiki Song of the Elves (rev 15386173), Fragment of Seren, Blood Blitz, Arianwyn and Essyllt, read 2026-12-22.

## S9-162 While Guthix Sleeps

**Retain.** While Guthix Sleeps: two assassins, two axemen with a mage, three elite black knights, Surok Magis with Fire Wave, the Balance Elemental, then two tormented demons with levels of 255.

Quest stage lines: 0.2, 1.0, 1.1, 2.3, 4.6, 4.19, 4.20, 6.0, 6.3, 6.4, 6.7.

Assumptions:

- The Wiki gives no shares for late prayer swaps, so a quarter of the damage of the assassins, the Balance Elemental and the demons is assumed to land. For Surok it says "significantly less" through Protect from Magic, taken as 40%.
- One style hurts the Balance Elemental for 40% of the fight and the demons for half of it. The flat armour of the elite black knights halves the damage dealt.
- Surok's specials count as answered with the right spells, and 85% of the casts are on him.

Alternatives:

- The Guardians of Armadyl can kill the tormented demons while you hide. Three combat styles shorten the Balance Elemental.

Changed:

- 2.263.0: new quest; an opponent that attacks with all styles joined the fight model.

Evidence:

- OSRS Wiki While Guthix Sleeps (rev 15431226), Surok Magis, Balance Elemental, Tormented Demon and Elite Black Knight, read 2026-12-22.

## S9-163 Desert Treasure II - The Fallen Empire

**Retain.** Desert Treasure II: the Ancient Guardian, the four Forgotten bosses, Kasonde, 2 minutes with Jhallan, the Mysterious Figure, then Sliske's four wights in a row.

Quest stage lines: 1.1, 3.0, 3.2, 4.1, 5.2, 9.2, 9.3, 10.0, 10.2, 10.3.

Assumptions:

- The Wiki gives no shares for late prayer swaps or for the time spent dodging. A quarter of the damage is assumed to land, less for the Leviathan and The Whisperer, and 50 to 90% of each fight is spent attacking.
- Kasonde heals 60 in all and Vardorvis 90, because the Wiki names the healing but gives no total.
- Jhallan's hits through Protect from Magic are taken as 40%, since the Wiki calls the prayer a great reduction.

Alternatives:

- Arclight deals 49% more damage to Duke Sucellus. Thralls and a second attack style shorten every fight.

Changed:

- 2.264.0: new quest.

Evidence:

- OSRS Wiki Desert Treasure II - The Fallen Empire (rev 15401542), Vardorvis, Duke Sucellus, The Leviathan, The Whisperer and their strategy pages, read 2026-12-22.

## S9-164 A Night at the Theatre

**Retain.** A Night at the Theatre: a vyrewatch, the Hespori, then the six bosses of the Theatre of Blood in Entry Mode.

Quest stage lines: 0.1, 3.4, 3.7, 4.1.

Assumptions:

- The Wiki lists the Hitpoints for 5 players, and one player faces a quarter of them.
- The Wiki gives no shares for late prayer swaps, dodged attacks or waiting. The estimate names its own share for each boss.

Alternatives:

- A team of up to 5, normal mode, or a salve amulet against the Pestilent Bloat.

Changed:

- 2.264.0: new quest.

Evidence:

- OSRS Wiki A Night at the Theatre (rev 15424739), Theatre of Blood/Entry Mode, the pages of the 6 bosses and Update:Theatre of Blood: Entry Mode Improvements, read 2026-12-22.

## S9-165 The Blood Moon Rises

**Retain.** The Blood Moon Rises: vyrewatch Sentinels, the Maiden and the Nylocas Vasilias, the Wyrd, and Lowerniel Drakan 4 times.

Quest stage lines: 0.3, 1.1, 1.2, 2.1, 4.2, 5.0, 5.2, 6.3, 7.1, 8.0.

Assumptions:

- Fights in Vampyrium are not estimated: supplies there are free and a death costs nothing.
- The Theatre return uses the Entry Mode numbers of A Night at the Theatre, which the Wiki calls harder.
- The Wiki gives no shares for dodged attacks. The estimate names its own share for each fight.

Alternatives:

- Ranged against the Wyrd keeps you out of his slams, but his magic hits up to 25 through prayer.

Changed:

- 2.264.0: new quest.

Evidence:

- OSRS Wiki The Blood Moon Rises (rev 15436903), Lowerniel Drakan, Wyrd, Vyrewatch Sentinel, Hallowed flail and Blisterwood flail, read 2026-12-22.

