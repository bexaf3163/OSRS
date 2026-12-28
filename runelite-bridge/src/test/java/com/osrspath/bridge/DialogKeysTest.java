package com.osrspath.bridge;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.Test;

/**
 * The dialogue options of a stage line are framed in the game's menu (live game, Shield of Arrav: the card said "pay Baraek", the player chose
 * "Can you sell me some furs?" and bought furs, because only the step's first conversation had a highlight).
 */
public class DialogKeysTest
{
	@Test public void theAnswersAfterDialogueAreTheKeys()
	{
		Set<String> keys = ActiveTarget.dialogKeysOf("Talk to Baraek in Varrock Square: ask about the Phoenix Gang, not furs. Dialogue: “Can you tell me where I can find the Phoenix Gang?”"
			+ " → “Okay. Have 20 gold coins.”.");
		assertEquals(Set.of("can you tell me where i can find the phoenix gang", "ok have 20 gold coins"), keys);
	}

	@Test public void quotesBeforeTheWordDialogueAreNotAnswers_andNoDialogueIsNoKeys()
	{
		assertEquals(Set.of(), ActiveTarget.dialogKeysOf("Talk to him (not “Can you sell me some furs?”)."));
		assertEquals(Set.of("yes"), ActiveTarget.dialogKeysOf("Ask (not “No”). Dialogue: “Yes.”."));
		assertEquals(Set.of(), ActiveTarget.dialogKeysOf(null));
	}

	@Test public void theMenuTextOfTheGameMatchesTheKey()
	{
		// The menu shows the option with its punctuation and sometimes with tags; both sides go through dialogKey.
		Set<String> keys = ActiveTarget.dialogKeysOf("Dialogue: “I'm in search of a quest.” → “Yes.”.");
		assertTrue(keys.contains(ActiveTarget.dialogKey("I'm in search of a quest.")));
		assertTrue(keys.contains(ActiveTarget.dialogKey("<col=ffffff>I’m in search of a quest</col>")));
		assertTrue(keys.contains(ActiveTarget.dialogKey("Yes")));
        assertEquals("punctuation and okay do not count", ActiveTarget.dialogKey("Ok, I'm ready... go on!"), ActiveTarget.dialogKey("Okay. I’m ready, go on"));
	}

    @Test public void theQuestOfTheStepIsStartedWithYes()
    {
        ActiveTarget tree = ActiveStepsTest.all().stream().filter(s -> "S7-05".equals(s.target.getStepId())).findFirst().get().target;
        assertTrue(OsrsPathWidgetOverlay.asksToStart("Start The Grand Tree quest?", tree));
        assertTrue("another quest is the player's own choice", !OsrsPathWidgetOverlay.asksToStart("Start the Watchtower quest?", tree));
        assertTrue(!OsrsPathWidgetOverlay.asksToStart("Select an Option", tree));
    }

	private static final String TITLE = "Select an Option";

	private static Set<Integer> framed(Set<String> line, Set<String> step, Set<String> said, String... menu)
	{
		return DialogMenu.framed(List.of(menu), List.of(line, step), said);
	}

	@Test public void aWayOutWaitsUntilNothingBetterIsLeft()
	{
		Set<String> step = Set.of("a man came to me with the kings seal", "none of the above", "where do i get ground cod", "where do i get ground kelp", "thanks");
		assertEquals(Set.of(2), framed(Set.of(), step, Set.of(), TITLE, "Time passes us by.", "A man came to me with the King's seal.", "None of the above."));
		assertEquals(Set.of(2), framed(Set.of(), step, Set.of(), TITLE, "Use a bucket of milk.", "None of the above."));
		String[] cook = {TITLE, "Where do I get Ground Cod?", "Where do I get Ground Kelp?", "Thanks!"};
		assertEquals(Set.of(1, 2), framed(Set.of(), step, Set.of(), cook));
		assertEquals("said already", Set.of(2), framed(Set.of(), step, Set.of("where do i get ground cod"), cook));
		assertEquals(Set.of(3), framed(Set.of(), step, Set.of("where do i get ground cod", "where do i get ground kelp"), cook));
	}

	@Test public void theAnswersOfTheLineComeFirst_andSomeDependOnTheMenu()
	{
		assertEquals(Set.of(2), framed(Set.of("lunch"), Set.of("breakfast", "lunch"), Set.of(), TITLE, "Breakfast", "Lunch"));
		ActiveTarget kebab = ActiveStepsTest.all().stream().filter(s -> "S9-115".equals(s.target.getStepId())).findFirst().get().target;
		List<TargetStages.StageLine> lines = kebab.getGuide().getStage().getStages().stream().map(TargetStages.StageStep::getSteps)
			.filter(all -> all.stream().anyMatch(l -> "adjustRecipe".equals(l.getK()))).findFirst().get();
		List<Set<String>> answers = DialogMenu.answers(kebab, lines, lines.stream().filter(l -> "adjustRecipe".equals(l.getK())).findFirst().get());
		String[] parts = {"meat", "salad", "spice", "sauce"};
		int[] wanted = {4, 2, 1, 3};
		for (int i = 0; i < 4; i++)
		{
			assertEquals(parts[i], Set.of(wanted[i]), DialogMenu.framed(
				List.of("Adjust number of " + parts[i] + " portions to:", "One.", "Two.", "Three.", "Four.", "Cancel."), answers, Set.of()));
		}
	}

	@Test public void theRewardMenuFramesTheSkillOfTheLine()
	{
		ActiveTarget t = new com.google.gson.Gson().fromJson("{\"stepId\":\"S9-139\"}", ActiveTarget.class);
		TargetStages.StageLine line = new com.google.gson.Gson().fromJson("{\"t\":\"Talk to Radimus. Then take the XP reward in Magic.\"}", TargetStages.StageLine.class);
		List<Set<String>> answers = DialogMenu.answers(t, List.of(line), line);
		assertEquals(Set.of(4), DialogMenu.framed(List.of(TITLE, "* Attack *", "* Defence *", "* Strength *", "--- Go to Skill Menu 2 ----", "No, I've got something else to do."), answers, Set.of()));
		assertEquals(Set.of(3), DialogMenu.framed(List.of(TITLE, "* Hitpoints *", "* Prayer *", "* Magic *", "--- Go to Skill Menu 3 ----"), answers, Set.of()));
	}

	@Test public void everyDialogueLineOfTheRouteYieldsItsAnswers_andShieldOfArravNamesBaraeksOption()
	{
		int lines = 0;
		Set<String> arravRow = new HashSet<>();
		for (ActiveStepsTest.Sent s : ActiveStepsTest.all())
		{
			TargetStages.Stage st = s.target.getGuide() == null ? null : s.target.getGuide().getStage();
			if (st == null)
			{
				continue;
			}
			for (TargetStages.StageStep row : st.getStages())
			{
				for (TargetStages.StageLine l : row.getSteps())
				{
					if (l.getT() != null && l.getT().contains("Dialogue:"))
					{
						lines++;
						assertTrue(s.name + ": " + l.getT(), !ActiveTarget.dialogKeysOf(l.getT()).isEmpty());
					}
					if (s.name.equals("S3-05") && row.getAt() == 3)
					{
						arravRow.addAll(ActiveTarget.dialogKeysOf(l.getT()));
					}
				}
			}
		}
		assertTrue("many lines carry a dialogue: " + lines, lines > 100);
		assertTrue(arravRow.toString(), arravRow.contains("can you tell me where i can find the phoenix gang"));
		assertTrue(arravRow.toString(), arravRow.contains("i want to become a member of your gang"));
	}
}
