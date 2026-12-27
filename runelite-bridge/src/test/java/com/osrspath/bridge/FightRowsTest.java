package com.osrspath.bridge;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import com.osrspath.bridge.HudModel.Icon;
import com.osrspath.bridge.HudModel.Line;
import com.osrspath.bridge.HudModel.Tone;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import org.junit.Test;

/** The rows of a boss line: the kit with its live state. */
public class FightRowsTest
{
	private static TargetStages.Fight fight()
	{
		TargetStages.Fight f = new TargetStages.Fight();
		f.setFoe("Giant Scarab");
		f.setAbout("about 4 min, 8 Shark, hits up to 20");
		f.setWear(Arrays.asList("Rune crossbow", "Broad bolts"));
		f.setCast("Fire Blast");
		f.setPray(Arrays.asList("Protect from Missiles", "Protect from Magic, or Protect from Melee"));
		return f;
	}

	private static ItemCounts of(String... names)
	{
		ItemCounts c = new ItemCounts();
		for (String n : names)
		{
			c.add(-1, ActiveTarget.nameKey(n), 1);
		}
		return c;
	}

	@Test
	public void eachRowSaysWhatIsDone()
	{
		List<Line> rows = FightRows.rows(Collections.singletonList(fight()), of("Rune crossbow"), ItemCounts.EMPTY, Map.of("Protect from Missiles", false));
		assertEquals("Giant Scarab: about 4 min, 8 Shark, hits up to 20", rows.get(0).getText());
		assertEquals(Arrays.asList("in the bag", "not with you", null, "off", null), Arrays.asList(rows.get(1).getRight(), rows.get(2).getRight(), rows.get(3).getRight(),
			rows.get(4).getRight(), rows.get(5).getRight()));
		assertEquals(Tone.DANGER, rows.get(2).getTone());

		rows = FightRows.rows(Collections.singletonList(fight()), of("Rune crossbow", "Broad bolts"), of("Rune crossbow", "Broad bolts"), Map.of("Protect from Missiles", true));
		assertEquals(Arrays.asList(Icon.CHECK, Icon.CHECK, Icon.CHECK), Arrays.asList(rows.get(1).getIcon(), rows.get(2).getIcon(), rows.get(4).getIcon()));
		assertEquals("on", rows.get(4).getRight());
	}

	@Test
	public void badFightsAreRefusedAndNoFightHasNoRows()
	{
		assertTrue(FightRows.rows(null, ItemCounts.EMPTY, ItemCounts.EMPTY, Map.of()).isEmpty());
		TargetStages.Fight nameless = new TargetStages.Fight();
		assertTrue(TargetStages.Fight.bad(Collections.singletonList(nameless)));
		assertTrue(TargetStages.Fight.bad(Collections.nCopies(TargetStages.Fight.MAX + 1, fight())));
		assertTrue(!TargetStages.Fight.bad(Collections.singletonList(fight())) && !TargetStages.Fight.bad(null));
	}

	/** Every prayer name the app sends is a prayer of the game, or a sentence of its own. */
	@Test
	public void theAppsPrayersAreTheGames()
	{
		int seen = 0;
		for (ActiveStepsTest.Sent sent : ActiveStepsTest.all())
		{
			TargetStages.Stage st = sent.target.getGuide().getStage();
			if (!sent.name.endsWith(" / fights") || st == null)
			{
				continue;
			}
			assertNull(sent.name, sent.target.prepare());
			for (TargetStages.StageStep s : st.getStages())
			{
				for (TargetStages.StageLine l : s.getSteps())
				{
					for (TargetStages.Fight f : ActiveTarget.nonNull(l.getF()))
					{
						for (String prayer : ActiveTarget.nonNull(f.getPray()))
						{
							seen++;
							assertTrue(prayer, prayer.contains(",") || PluginNavigation.prayer(prayer) != null);
						}
					}
				}
			}
		}
		assertTrue("fights with prayers: " + seen, seen > 5);
		assertNotNull(PluginNavigation.prayer("Protect from Melee"));
	}
}
