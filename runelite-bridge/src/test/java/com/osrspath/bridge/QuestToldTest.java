package com.osrspath.bridge;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import com.google.gson.Gson;
import java.util.List;
import org.junit.Test;

/** Words the game picks for each player stand in the line instead of the phrase for them. */
public class QuestToldTest
{
	private static final String STAGE = "{'kind':'varp','id':1,'told':[{'say':'the words Aris gave you','start':'again?','vars':[{'varbit':1},{'varbit':2}],'words':['Carlem','Aber']}],"
		+ "'stages':[{'at':0,'steps':[{'t':'Say the words Aris gave you, in order.','s':'Say the words Aris gave you','k':'say'}]}]}";

	@Test
	public void theLineSaysThePickedWords()
	{
		TargetStages.Stage stage = new Gson().fromJson(STAGE.replace('\'', '"'), TargetStages.Stage.class);
		TargetStages.StageLine line = stage.getStages().get(0).getSteps().get(0);
		stage.count(v -> 0);
		assertEquals("two words with one place are not picked yet", "Say the words Aris gave you, in order.", line.getT());
		assertTrue(stage.count(v -> v.getVarbit() == 1 ? 1 : 0));
		assertEquals("Say Aber, Carlem, in order.", line.getT());
		assertEquals("Say Aber, Carlem", line.getS());
		assertTrue("the phrase of the app still finds the line", line.says("the words Aris gave you"));
		assertTrue("the same words again change nothing", !stage.count(v -> v.getVarbit() == 1 ? 1 : 0));
	}

	@Test
	public void theAnswersOfALineAreFramedAtThatLine()
	{
		ActiveTarget t = ActiveStepsTest.all().stream().filter(s -> "S9-80".equals(s.target.getStepId())).findFirst().get().target;
		assertTrue(t.getGuide().getStage().expandRepeats());
		List<TargetStages.StageLine> lines = t.getGuide().getStage().getStages().stream().map(TargetStages.StageStep::getSteps)
			.filter(steps -> steps.stream().anyMatch(l -> "talkAstrid1".equals(l.getK()))).findFirst().get();
		TargetStages.StageLine astrid = lines.stream().filter(l -> "talkAstrid1".equals(l.getK())).findFirst().get();
		TargetStages.StageLine other = lines.stream().filter(l -> l.getD() == null).findFirst().get();
		assertTrue(DialogMenu.answers(t, lines, astrid).get(1).contains(ActiveTarget.dialogKey("Archery is a noble art!")));
		assertTrue(!DialogMenu.answers(t, lines, other).get(2).contains(ActiveTarget.dialogKey("Archery is a noble art!")));
	}

	/** What the card says once the game showed the text. */
	private static String after(String step, String key, String... texts)
	{
		TargetStages.Stage stage = ActiveStepsTest.all().stream().filter(s -> step.equals(s.target.getStepId())).findFirst().get().target.getGuide().getStage();
		assertTrue(stage.expandRepeats());
		java.util.Map<String, Integer> kept = new java.util.HashMap<>();
		for (String text : texts)
		{
			for (QuestTold told : stage.getTold())
			{
				for (QuestCount.Assigned v : told.getVars())
				{
					Integer n = v.heard(text);
					if (n != null)
					{
						kept.put(v.key(), n);
					}
				}
			}
		}
		stage.count(v -> v.getSaid() == null ? 0 : kept.getOrDefault(v.key(), -1));
		return stage.getStages().stream().flatMap(s -> s.getSteps().stream()).filter(l -> key.equals(l.getK())).findFirst().get().getT();
	}

	@Test
	public void answersTheGameShowedOnceStayOnTheCard()
	{
		String flag = "You can see a tattered flag blowing in the wind. The ";
		String ship = after("S9-33", "dyeFlags", flag + "skull emblem is coloured red.", flag + "top half of the flag is coloured blue.");
		assertTrue(ship, ship.contains("skull emblem red, top half blue, bottom half."));
		String valves = after("S9-156", "valveStep", "For the tree to be healthy, it requires 29 gallons of water.");
		assertTrue(valves, valves.contains("set the north valve to 3 and the south valve to 2."));
		// Quest Helper's own examples of the door's code.
		assertTrue(after("S9-122", "metalDoorSolver", "It reads IFCB.").contains("with 0, 2, 3, 5."));
		assertTrue(after("S9-122", "metalDoorSolver", "It reads BIAF.").contains("with 1, 3, 4, 2."));
	}

	@Test
	public void anAnswerTheVariableHoldsIsFramed()
	{
		TargetStages.Stage stage = ActiveStepsTest.all().stream().filter(s -> "S7-03".equals(s.target.getStepId())).findFirst().get().target.getGuide().getStage();
		stage.count(v -> v.getVarbit() != null && v.getVarbit() == 602 ? 2 : 0);
		TargetStages.StageLine line = stage.getStages().stream().flatMap(s -> s.getSteps().stream()).filter(l -> "fireBalistaConditional".equals(l.getK())).findFirst().get();
		assertTrue(line.getT(), ActiveTarget.dialogKeysOf(line.getT()).contains("0003"));
	}

	@Test
	public void theRiddleNamesTheFluid()
	{
		String[] riddle = {"A", "B", "B", "C", "D", "E"};
		for (String[] of : new String[][] {{"A", "fluid 1"}, {"B", "fluid 2"}, {"C", "fluid 3"}, {"E", "fluid 4"}, {"D", "fluid 5"}})
		{
			String text = String.format("%s is directly left of %s.\n%s is next to %s.\n%s is directly right of %s.\n", (Object[]) riddle).replaceAll("\\b" + of[0] + "\\b", "Cleansing fluid");
			String line = after("S9-34", "potionPuzzle", text);
			assertTrue(text + line, line.contains("Take " + of[1] + " ("));
		}
	}

	@Test
	public void theTowersTextsOpenItsChests()
	{
		String white = "<col=FAF9F6>";
		String book = after("S9-116", "openKeywordChestSouthWest", "I arrived at the tower, " + white + "Disconcerted</col> and full\nof nerves, with no sign of " + white
			+ "Nature</col>\nI prayed to " + white + "Obey</col> and\n" + white + "Invoke</col> the Final Dawn.");
		assertTrue(book, book.contains("The passcode is D, N, O, I."));
		String verse = "<col=faf9f6>";
		String arrows = after("S9-116", "inputArrows", verse + "Takam</col> the sun\n" + verse + "Makt</col> the wind\n" + verse + "Takam</col> again\n" + verse + "Silam</col> the end");
		assertTrue(arrows, arrows.contains("in right, up, right, left to open"));
		String phrase = after("S9-116", "tellJanusPasscode", "Moki - Huka - Ami");
		assertTrue(phrase, phrase.contains("→ “Moki” → “Huka” → “Ami”"));
	}

	@Test
	public void plaquesNameTheOrder()
	{
		String chompy = after("S9-12", "cookChompy", "Rantz|Me wants Onion wiv mine!", "Bugs|Me has to have equa leaves wiv mine!", "Fycie|Me's wants tomato wiv mine!");
		assertTrue(chompy, chompy.contains("with onion, equa leaves, tomato."));
		String errand = after("S9-26", "talkToSecretary", "Purple Pewter Secretary|We need 4 pieces of iron ore in the next 14 minutes.");
		assertTrue(errand, errand.contains("bring them 4 iron ore, not noted"));
		String bars = after("S9-26", "talkToDirector", "Purple Pewter Director|We need 3 bars of steel in the next 16 minutes.");
		assertTrue(bars, bars.contains("bring them 3 steel bars, not noted"));
		String tomb = after("S9-160", "solveCryptPuzzle", "Four friends met. The one from Karville sat at the north of the table opposite the one with the axe. The one with a crossbow asked the others.");
		assertTrue(tomb, tomb.contains("Tristan north, Camorra south, Aivas west, the last one east."));
		String urns = after("S9-103", "solveTombRiddle", "The goddess of companionship arrived just before the god of health. To the one that arrived first, he offered a necklace. The one that was offered a carving came from just south.");
		assertTrue(urns, urns.contains("from north to south: baboon, human, crocodile, scarab."));
		assertTrue(after("S9-138", "solvePanelPuzzle", "It reads 'R 4'", "It reads 'O 0'", "It reads 'S 4'", "It reads 'E 9'").startsWith("Enter 4, 0, 4, 9 on"));
	}

	@Test
	public void anEmptyOrUnknownPlaceIsNoWord()
	{
		QuestTold told = new Gson().fromJson("{\"say\":\"x\",\"vars\":[{\"varbit\":1}],\"words\":[\"\",\"TIME\"]}", QuestTold.class);
		assertNull(told.picked(v -> 0));
		assertNull(told.picked(v -> 12));
		assertEquals(List.of("TIME"), told.picked(v -> 1));
	}
}
