package com.osrspath.bridge;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.Test;

/** What a puzzle window frames, by what it shows. */
public class PuzzleTest
{
	/** The values of a window by name: "b420", "x511.9". */
	private static final class Screen implements Puzzle.Window
	{
		private final Map<String, Integer> values = new HashMap<>();
		private final List<Integer> models;

		private int[] list = {};
		private List<String> rows = List.of();

		Screen rows(int group, int child, String... texts)
		{
			list = new int[] {group, child};
			rows = Arrays.asList(texts);
			return this;
		}

		@Override
		public int[] find(String words, boolean exact, int group, int child)
		{
			int at = Arrays.equals(list, new int[] {group, child}) ? (int) rows.stream().takeWhile(r -> exact ? !r.equals(words) : !r.contains(words)).count() : rows.size();
			return at < rows.size() ? new int[] {group, child, at} : null;
		}

		Screen(Integer... models)
		{
			this.models = Arrays.asList(models);
		}

		Screen set(String name, int value)
		{
			values.put(name, value);
			return this;
		}

		@Override
		public int read(char kind, int... id)
		{
			String name = kind + Arrays.stream(id).mapToObj(String::valueOf).collect(Collectors.joining("."));
			return values.getOrDefault(name, kind == 'b' || kind == 'c' || kind == 'p' || kind == 'v' ? 0 : MISSING);
		}

		@Override
		public int child(char kind, int number, int... id)
		{
			return models.indexOf(number);
		}
	}

	private static String framed(Puzzle p, Screen s)
	{
		return p.buttons(s).stream().map(b -> Arrays.stream(b).mapToObj(String::valueOf).collect(Collectors.joining("."))).collect(Collectors.joining(" "));
	}

	private static final Puzzle DOOR = Puzzle.parse("grid 420 147.4 1111111111111111111111111 5");

	private static Screen board(int[] tiles)
	{
		Screen s = new Screen();
		for (int i = 0; i < tiles.length; i++)
		{
			s.set("b" + (420 + i), tiles[i]);
		}
		return s;
	}

	private static void click(int[] board, int at)
	{
		for (int i = 0; i < 25; i++)
		{
			if (Math.abs(i % 5 - at % 5) <= 1 && Math.abs(i / 5 - at / 5) <= 1)
			{
				board[i] ^= 1;
			}
		}
	}

	@Test
	public void theFramedTilesTurnTheWholeDoorToGold()
	{
		Random random = new Random(7);
		for (int round = 0; round < 200; round++)
		{
			int[] board = new int[25];
			Arrays.fill(board, 1);
			int made = random.nextInt(12);
			for (int i = 0; i < made; i++)
			{
				click(board, random.nextInt(25));
			}
			List<int[]> todo = DOOR.buttons(board(board));
			assertTrue(todo.size() + " clicks for " + made, todo.size() <= made);
			for (int[] b : todo)
			{
				int left = DOOR.buttons(board(board)).size();
				click(board, b[1] - 4);
				assertEquals("one frame less with each click", left - 1, DOOR.buttons(board(board)).size());
			}
			assertEquals(25, Arrays.stream(board).sum());
		}
		int[] odd = new int[25];
		Arrays.fill(odd, 1, 25, 1);
		assertEquals("no clicks turn one corner alone", "", framed(DOOR, board(odd)));
	}

	@Test
	public void thePowerGridFramesItsWrongTiles()
	{
		Puzzle grid = Puzzle.parse("grid 7811 624.2.0 0144");
		assertEquals("a straight pipe fits both ways", "624.2.1 624.2.3",
			framed(grid, new Screen().set("b7811", 0).set("b7812", 3).set("b7813", 2).set("b7814", 1)));
	}

	@Test
	public void theFirstRuleThatHoldsNamesTheButton()
	{
		Puzzle pipes = Puzzle.parse("rules b3343=1 m511.9!22547 > 511.15; b3343=1 x511.9-x511.10<-2 > 511.19; m511.9!22547 > 511.9");
		Screen s = new Screen().set("m511.9", 1).set("x511.9", 10).set("x511.10", 20);
		assertEquals("not selected yet", "511.9", framed(pipes, s));
		assertEquals("turn it", "511.15", framed(pipes, s.set("b3343", 1)));
		assertEquals("then move it", "511.19", framed(pipes, s.set("m511.9", 22547)));
		assertEquals("in place", "", framed(pipes, s.set("x511.9", 19)));
		assertEquals("a closed window has no values", "", framed(pipes, new Screen()));
	}

	@Test
	public void theFramedSquaresAddUpToEverySum()
	{
		Puzzle door = Puzzle.parse("sums 665.19 665.26 665.32.0");
		Random random = new Random(3);
		for (int round = 0; round < 300; round++)
		{
			int[] sums = new int[10];
			for (int i = 0; i < 25; i++)
			{
				boolean marked = random.nextBoolean();
				sums[i / 5] += marked ? i % 5 + 1 : 0;
				sums[5 + i % 5] += marked ? i / 5 + 1 : 0;
			}
			Screen s = new Screen();
			for (int i = 0; i < 5; i++)
			{
				s.set("t665." + (26 + i), sums[i]).set("t665." + (19 + i), sums[5 + i]);
			}
			int[] left = sums.clone();
			for (int[] b : door.buttons(s))
			{
				left[b[2] / 5] -= b[2] % 5 + 1;
				left[5 + b[2] % 5] -= b[2] / 5 + 1;
			}
			assertArrayEquals(new int[10], left);
		}
		assertEquals("no window", "", framed(door, new Screen()));
	}

	@Test
	public void anEggPieceIsTurnedAndThenGetsItsSpot()
	{
		Puzzle egg = Puzzle.parse("jigsaw 922.0 922.7 57106,194,121 57109,217,27");
		Screen s = new Screen(5, 57109).set("r922.7.1", 256);
		assertEquals("922.7.1", framed(egg, s));
		assertEquals("922.7.1 922.0.217.27.50.50", framed(egg, s.set("r922.7.1", 0)));
	}

	@Test
	public void twoTilesChangePlacesBeforeAnyIsTurned()
	{
		Puzzle map = Puzzle.parse("swap 61,-1,62,63 71,-1,72,73 305.2.0");
		Screen s = new Screen().set("b61", 3).set("b62", 2).set("b63", 1).set("b72", 1);
		assertEquals("305.2.0 305.2.3", framed(map, s));
		assertEquals("305.2.2", framed(map, s.set("b61", 1).set("b63", 3)));
		assertEquals("", framed(map, s.set("b72", 0)));
	}

	@Test
	public void aChargeIsDraggedToItsSquareThenTheButton()
	{
		Puzzle golem = Puzzle.parse("drag 15165 16,10 838.32.0 838.4");
		Screen s = new Screen().set("b15165", 16).set("b15166", 3);
		assertEquals("838.32.3 838.32.10", framed(golem, s));
		assertEquals("838.4", framed(golem, s.set("b15166", 10)));
	}

	/** The rune door of The Fremennik Exiles: 9 guesses are allowed. */
	@Test
	public void theCodeOfSymbolsIsFoundInEightGuesses()
	{
		int[] pictures = {2244, 2259, 2260, 2261, 2262, 2263};
		Puzzle door = Puzzle.parse("code 9481 9477 622.38 9 622.8 7 622.33 2264 2265 2244,2259,2260,2261,2262,2263");
		for (int n = 0; n < 1296; n++)
		{
			int[] code = {n / 216, n / 36 % 6, n / 6 % 6, n % 6}, now = {-1, -1, -1, -1};
			Screen s = new Screen();
			int guesses = 0;
			while (!Arrays.equals(code, now))
			{
				for (String todo = framed(door, s); !todo.equals("622.33"); todo = framed(door, s))
				{
					assertFalse("nothing to click for " + n, todo.isEmpty());
					int place = (Integer.parseInt(todo.split(" ")[0].substring(4)) - 8) / 7;
					now[place] = (now[place] + 1) % 6;
					s.set("b" + (9477 + place), now[place] + 1);
				}
				int[] left = code.clone();
				int right = 0, near = 0;
				for (int j = 0; j < 4; j++)
				{
					s.set("g622." + (38 + 9 * guesses) + "." + j, pictures[now[j]]);
					right += now[j] == code[j] ? 1 : 0;
					int symbol = now[j], at = IntStream.range(0, 4).filter(k -> left[k] == symbol).findFirst().orElse(-1);
					near += at < 0 ? 0 : 1;
					if (at >= 0)
					{
						left[at] = -1;
					}
				}
				for (int j = 0; j < near; j++)
				{
					s.set("g622." + (38 + 9 * guesses) + "." + (4 + j), j < right ? 2264 : 2265);
				}
				s.set("b9481", ++guesses);
			}
			assertTrue(n + " takes " + guesses, guesses <= 8);
		}
		assertEquals("a row that is not drawn yet", "", framed(door, new Screen().set("b9481", 1)));
	}

	@Test
	public void aTextOfALaterPluginDrawsNothing()
	{
		for (String g : new String[]{"", "maze 1 2", "grid 420 147.4", "grid x 147.4 11", "rules b1=1", "rules q1=1 > 1.2", "sums 1.2", "jigsaw 1.2 1.3 7,8", "swap 1,2 3 1.2.0"})
		{
			assertNull(g, Puzzle.parse(g));
		}
	}

	@Test
	public void aRowIsFoundByItsWords()
	{
		Screen trees = new Screen().rows(187, 3, "1: Tree Gnome Village", "2: Gnome Stronghold", "4: Grand Exchange");
		Puzzle exchange = Puzzle.parse("text 219.1,187.3 Grand Exchange");
		assertEquals("187.3.2", framed(exchange, trees));
		assertEquals("another list is open", "", framed(exchange, new Screen().rows(300, 16, "Grand Exchange")));
	}

	@Test
	public void aProductIsFramedByItsWholeName()
	{
		Screen make = new Screen().rows(270, 14, "Maple shortbow (u)", "Maple longbow (u)", "Maple longbow");
		assertEquals("270.14.2", framed(Puzzle.parse("make 270.14,312.0 Maple longbow"), make));
		assertEquals("one of several", "270.14.1", framed(Puzzle.parse("make 270.14,312.0 Oak longbow (u)|Maple longbow (u)"), make));
	}

	@Test
	public void theDialsOfAFairyRingTurnToTheCode()
	{
		// ringWindow("AJR") of the app, for a code the player has not been to: J is the dial's value 3, R its value 2.
		Puzzle ajr = Puzzle.parse("rules b3997=1 v381.24=1 b3985!0 > 381.24; v398.19=1 b3985!0 > 398.19; v398.21=1 b3986!3 > 398.21; v398.23=1 b3987!2 > 398.23; v398.26=1 > 398.26");
		Screen ring = new Screen().set("v398.19", 1).set("v398.21", 1).set("v398.23", 1).set("v398.26", 1).set("v381.24", 1).set("b3985", 1);
		assertEquals("398.19", framed(ajr, ring));
		assertEquals("the travel log takes one click", "381.24", framed(ajr, ring.set("b3997", 1)));
		assertEquals("398.21", framed(ajr, ring.set("b3985", 0)));
		assertEquals("398.23", framed(ajr, ring.set("b3986", 3)));
		assertEquals("teleport", "398.26", framed(ajr, ring.set("b3987", 2)));
	}

	@Test
	public void anEmoteIsFoundByItsPicture()
	{
		Screen tab = new Screen(700, 701, 705, 2426);
		assertEquals("216.2.3", framed(Puzzle.parse("emote 2426"), tab));
		assertEquals("not in the list", "", framed(Puzzle.parse("emote 714"), tab));
		Puzzle mimic = Puzzle.parse("emote 2420 705 703");
		assertEquals("nothing asked yet", "", framed(mimic, tab));
		assertEquals("216.2.2", framed(mimic, tab.set("b2420", 1)));
	}

	private static Puzzle ofLine(String step, String line) throws Exception
	{
		String all = new String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get("../src/data/generated/questWays.json")), java.nio.charset.StandardCharsets.UTF_8);
		return Puzzle.parse(new com.google.gson.Gson().fromJson(all, com.google.gson.JsonObject.class).getAsJsonObject(step).getAsJsonObject(line).get("g").getAsString());
	}

	@Test
	public void theDialsOfALockTurnTheShortWay() throws Exception
	{
		Puzzle nalia = ofLine("S9-49", "enterCode");
		int[] dials = {1, 9, 4, 0, 9};
		Screen s = new Screen().set("v809.4", 1);
		int clicks = 0;
		while (true)
		{
			for (int i = 0; i < 5; i++)
			{
				s.set("c" + (1113 + i), dials[i]);
			}
			String next = framed(nalia, s);
			if (next.equals("809.5"))
			{
				break;
			}
			int button = Integer.parseInt(next.substring("809.4.".length())) - 3;
			dials[button / 7] = Math.floorMod(dials[button / 7] + (button % 7 == 0 ? -1 : 1), 10);
			assertTrue("no end", ++clicks < 30);
		}
		assertEquals("[3, 3, 4, 4, 9]", Arrays.toString(dials));
		assertEquals(2 + 4 + 0 + 4 + 0, clicks);
	}

	@Test
	public void aWrongArrowIsTakenBack() throws Exception
	{
		Puzzle gate = ofLine("S9-157", "openNorthGate");
		Screen s = new Screen().set("c1119", 0).set("c1120", 0);
		assertEquals("left", "810.8", framed(gate, s));
		assertEquals("then up", "810.6", framed(gate, s.set("c1119", 3).set("c1120", 1)));
		assertEquals("right was wrong", "810.14", framed(gate, s.set("c1119", 7).set("c1120", 2)));
		assertEquals("all 4 are in", "810.15", framed(gate, s.set("c1119", 179).set("c1120", 4)));
	}

	@Test
	public void theSpiceBoxGetsItsCode() throws Exception
	{
		Puzzle box = ofLine("S9-115", "enterCodeWrapper");
		Screen s = new Screen().set("v888.1", 1);
		assertEquals("888.6.2", framed(box, s));
		assertEquals("888.6.8", framed(box, s.set("t888.5.0", 2)));
		assertEquals("a wrong digit", "888.6.20", framed(box, s.set("t888.5.1", 7)));
		assertEquals("888.7", framed(box, s.set("t888.5.1", 5).set("t888.5.2", 4).set("t888.5.3", 6)));
	}

	@Test
	public void theBalloonReachesTaverley() throws Exception
	{
		Puzzle flight = ofLine("S9-14", "doPuzzle");
		Map<String, Integer> lift = Map.of("471.17", 2, "471.24", 1, "471.27", 0, "471.6", -1, "471.9", -2);
		int[] end = {5, 8, 5}, length = {20, 20, 20}, start = {5, 5, 8};
		for (int map = 0; map < 3; map++)
		{
			int height = start[map];
			for (int x = 0; x < length[map]; x++)
			{
				height += lift.get(framed(flight, new Screen().set("b2884", map + 1).set("b2882", x).set("b2883", height)));
			}
			assertEquals("map " + (map + 1), end[map], height);
		}
	}

	@Test
	public void theLettersOfAnOldLockAreSet() throws Exception
	{
		Puzzle door = ofLine("S9-70", "sirRenStep.pwEnterDoorCode");
		int[] letters = {1, 1, 1, 1};
		Screen s = new Screen().set("b666", 3);
		String next = "";
		for (int clicks = 0; clicks < 60 && !next.equals("285.56"); clicks++)
		{
			for (int i = 0; i < 4; i++)
			{
				s.set("t285." + (43 + i), letters[i]);
			}
			next = framed(door, s);
			int button = Integer.parseInt(next.substring(4)) - 47;
			if (button < 8)
			{
				letters[button / 2] = Math.floorMod(letters[button / 2] - 1 + (button % 2 == 0 ? -1 : 1), 26) + 1;
			}
		}
		assertArrayEquals("RAIN", new int[] {18, 1, 9, 14}, letters);
		assertEquals("no word yet", "", framed(door, s.set("b666", 0)));
	}

	@Test
	public void theFluteGetsItsTune() throws Exception
	{
		Puzzle flute = ofLine("S9-125", "playSnakeCharm");
		int[] notes = new int[8], fingers = {63, 62, 60, 56, 48, 32, 1};
		int page = 3;
		Screen s = new Screen().set("v282.20", 1);
		for (int clicks = 0; clicks < 40; clicks++)
		{
			for (int i = 0; i < 8; i++)
			{
				s.set("b" + (1395 + i), i == page ? 0 : notes[i]); // the shown page is kept when it is left
			}
			String next = framed(flute, s.set("b1420", page).set("b1411", notes[page]).set("b1413", notes[page] >> 6));
			int button = Integer.parseInt(next.substring(4));
			if (button == 20)
			{
				break;
			}
			page += button == 21 ? 1 : button == 22 ? -1 : 0;
			notes[page] = button == 11 ? notes[page] ^ 64 : button < 19 ? notes[page] & 64 | fingers[button - 12] : notes[page];
		}
		assertArrayEquals(new int[] {63, 56, 62, 60, 127, 32, 1, 48}, notes);
	}

	@Test
	public void theDecoderTakesTheDigitsOfTheKey() throws Exception
	{
		Puzzle panel = ofLine("S9-122", "metalDoorSolver");
		int[] models = {50567, 50542, 50540, 50557, 50562, 50555, 50568, 50566, 50575, 50553}, code = {9, 0, 4, 4};
		Screen s = new Screen();
		assertEquals("the key was not read", "", framed(panel, s.set("m903.25", models[0])));
		for (int i = 0; i < 4; i++)
		{
			s.set("k0." + i, code[i] + 1);
		}
		assertEquals("a wrong digit goes back", "903.24", framed(panel, s.set("t903.26", 3)));
		s.set("t903.26", Puzzle.Window.MISSING);
		for (int entered = 0, dial = 7; entered < 4; )
		{
			String next = framed(panel, s.set("m903.25", models[dial]));
			if (next.equals("903.23"))
			{
				assertEquals(code[entered], dial);
				s.set("t903." + (26 + entered++), dial);
				continue;
			}
			assertEquals("903.21", next);
			dial = (dial + 1) % 10;
		}
		assertEquals("all 4 are in", "903.23", framed(panel, s));
	}

	@Test
	public void theClockHandsTurnTheShortWay() throws Exception
	{
		Puzzle clock = ofLine("S9-165", "castleDrakan.solveWesternClockPW");
		assertEquals("11 is 1 back from 12", "963.11", framed(clock, new Screen()));
		assertEquals("963.10", framed(clock, new Screen().set("b15514", 7)));
		assertEquals("the small hand is next", "963.15", framed(clock, new Screen().set("b15514", 11).set("b15513", 11)));
		assertEquals("", framed(clock, new Screen().set("b15514", 11).set("b15513", 9)));
	}

	@Test
	public void booksSwapPlacesWithoutTurns() throws Exception
	{
		Puzzle shelf = ofLine("S9-165", "castleDrakan.fmkGildedBookPuzzlePW");
		Screen s = new Screen();
		for (int i = 0; i < 8; i++)
		{
			s.set("b" + (15550 + i), i == 1 ? 6 : i == 5 ? 2 : i + 1);
		}
		assertEquals("962.5.1 962.5.5", framed(shelf, s));
		assertEquals("", framed(shelf, s.set("b15551", 2).set("b15555", 6)));
	}

	@Test
	public void toolsAndPipesGoToTheirParts() throws Exception
	{
		Puzzle cannon = ofLine("S7-08", "pwFixMulticannon"), pipes = ofLine("S9-41", "connectPipes"), gems = ofLine("S1-07", "pwSolveFireplacePuzzle");
		Screen s = new Screen().set("v409.1", 1);
		assertEquals("pliers", "409.2", framed(cannon, s));
		assertEquals("safety switch", "409.7", framed(cannon, s.set("b2236", 1)));
		assertEquals("hook", "409.3", framed(cannon, s.set("b2238", 1)));
		assertEquals("gear", "409.9", framed(cannon, s.set("b2239", 1).set("b2235", 1)));
		assertEquals("A", "262.41", framed(pipes, s));
		assertEquals("A in hand goes to 3", "262.40", framed(pipes, s.set("p261", 1)));
		assertEquals("then B", "262.42", framed(pipes, s.set("p261", 0).set("v262.22", 1)));
		assertEquals("sapphire", "555.19", framed(gems, s));
		assertEquals("zenyte after diamond", "555.11", framed(gems, s.set("b4057", 3)));
		assertEquals("a wrong order", "", framed(gems, s.set("b4057", 2)));
	}

	@Test
	public void discsAddUpToTheNumbers() throws Exception
	{
		Puzzle machine = ofLine("S9-43", "unlockMachine"), yewnock = ofLine("S9-132", "unveilEvil.solveYewnocksMachinePuzzle");
		// The bag: orange circle 2, green square 16, violet pentagon 35, red circle 1, blue triangle 15.
		Screen s = new Screen().set("i185.0.0", 9601).set("i185.0.1", 9611).set("i185.0.2", 9624).set("i185.0.3", 9597).set("i185.0.4", 9614);
		assertEquals("no window", "", framed(machine, s));
		s.set("v145.12", 1).set("b2510", 16);
		assertEquals("the green square", "185.0.1", framed(machine, s));
		assertEquals("into the slot", "145.8", framed(machine, s.set("p856", 9611)));
		assertEquals("the lock is ready", "145.12", framed(machine, s.set("p849", 9611)));
		s.set("v145.12", 0).set("v189.39", 1).set("b2511", 35).set("b2512", 3).set("b2513", 31).set("p856", 0);
		assertEquals("31 needs 3 discs, and 1 + 2 are taken", "", framed(machine, s));
		s.set("i185.0.5", 9598).set("i185.0.6", 9605).set("i185.0.7", 9612).set("b2513", 26);
		assertEquals("35 first", "185.0.2", framed(machine, s));
		s.set("p850", 9624).set("i185.0.2", 0);
		assertEquals("then 2 + 1", "185.0.0", framed(machine, s));
		assertEquals("a disc that does not fit goes back", "189.38", framed(machine, s.set("p851", 9614)));
		s.set("i852.0.0", 9601).set("i852.0.1", 9605).set("i852.0.2", 9597).set("v848.26", 1).set("p3997", 9597).set("p3998", 9601).set("p3999", 9598);
		assertEquals("3 from one disc, 2 + 1 from two", "852.0.1", framed(yewnock, s));
	}

	@Test
	public void aPinLockOpensInSixTries() throws Exception
	{
		Puzzle lock = ofLine("S9-157", "lockpickChest");
		int[] code = {0, 5, 3, 1}, pins = new int[4];
		Screen s = new Screen();
		assertEquals("no window", "", framed(lock, s));
		for (int i = 0; i < 24; i++)
		{
			s.set("x811.9." + i, i / 6 * 27).set("y811.9." + i, i % 6 * 32);
		}
		int tries = 0;
		while (!Arrays.equals(code, pins))
		{
			for (String next = framed(lock, s); !next.equals("811.15"); next = framed(lock, s))
			{
				int cell = Integer.parseInt(next.split(" ")[0].substring("811.9.".length()));
				pins[cell / 6] = cell % 6;
				s.set("c" + (1121 + cell / 6), cell % 6);
			}
			int tried = 0, answer = 0;
			for (int j = 3; j >= 0; j--)
			{
				tried = tried * 6 + pins[j];
				answer = answer * 3 + (pins[j] == code[j] ? 2 : 0);
			}
			s.set("c" + (1127 + 2 * tries), tried).set("c" + (1128 + 2 * tries), answer);
			assertTrue("no end", ++tries <= 6);
		}
	}

	/** Every puzzle the app sends is one this plugin reads. */
	@Test
	public void theAppsPuzzlesAreRead() throws Exception
	{
		String all = new String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get("../src/data/generated/questWays.json")), java.nio.charset.StandardCharsets.UTF_8);
		java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"g\":\"([^\"]+)\"").matcher(all);
		int found = 0;
		while (m.find())
		{
			assertTrue(m.group(1), Puzzle.parse(m.group(1)) != null);
			found++;
		}
		assertTrue(found + " puzzles", found >= 63);
	}

	@Test
	public void theBestStylePicksTheGear()
	{
		Puzzle gear = Puzzle.parse("gear 260.42 Whip|Helm;Bow;Staff");
		Screen w = new Screen().rows(260, 42, "Staff", "Helm", "Bow", "Whip").set("l0", 60).set("l2", 60).set("l4", 80).set("l6", 70);
		assertEquals("melee 120 ties ranged 80 x 1.5", "260.42.3 260.42.1", text(gear.buttons(w)));
		assertEquals("260.42.0", text(gear.buttons(w.set("l6", 90))));
		assertEquals("260.42.2", text(gear.buttons(w.set("l4", 95))));
	}

	private static String text(List<int[]> buttons)
	{
		return buttons.stream().map(b -> b[0] + "." + b[1] + "." + b[2]).collect(java.util.stream.Collectors.joining(" "));
	}
}
