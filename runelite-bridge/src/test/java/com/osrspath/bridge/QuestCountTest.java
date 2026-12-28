package com.osrspath.bridge;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import com.google.gson.Gson;
import com.google.gson.reflect.TypeToken;
import java.util.List;
import org.junit.Test;

/** Hand-ins the game counts itself, on the real data the app sends. */
public class QuestCountTest
{
	private static TargetStages.Stage stage(String step)
	{
		TargetStages.Stage stage = ActiveStepsTest.all().stream().map(s -> s.target)
			.filter(t -> step.equals(t.getStepId()) && t.getGuide() != null && t.getGuide().getStage() != null).findFirst().orElseThrow().getGuide().getStage();
		assertNull(stage.problem(64));
		return stage;
	}

	private static String line(TargetStages.Stage stage, int at, String k)
	{
		return stage.getStages().get(stage.indexFor(at)).getSteps().stream().filter(l -> k.equals(l.getK())).findFirst().orElseThrow().shown();
	}

	@Test
	public void theLineNamesWhatIsStillDue()
	{
		// Priest in Peril: 28 of the 50 essence were handed in (varp 302 is 10 at the first).
		TargetStages.Stage priest = stage("S8-01");
		assertTrue(priest.count(v -> 38));
		assertEquals("Bring Drezel 22 unnoted essence (rune or pure)", line(priest, 38, "bringDrezelEssence"));
		assertFalse("the same count again changes nothing", priest.count(v -> 38));
		assertEquals(List.of(22), essence(priest, 38));
		priest.count(v -> 10);
		assertEquals("half of 50: a bag does not hold them all", List.of(25), essence(priest, 10));
		// The number comes from the app's text each time, not from the last one.
		priest.count(v -> 50);
		assertEquals("Bring Drezel 10 unnoted essence (rune or pure)", line(priest, 50, "bringDrezelEssence"));
		// The bag list asks for them too, and for nothing once all are there.
		assertEquals(List.of(10), essence(priest, 50));
		priest.count(v -> 60);
		assertEquals(List.of(), essence(priest, 60));
		// Before the hand-in the variable is the quest's stage: all 50.
		priest.count(v -> 4);
		assertEquals("Bring Drezel 50 unnoted essence (rune or pure)", line(priest, 10, "bringDrezelEssence"));
	}

	private static List<Integer> essence(TargetStages.Stage stage, int at)
	{
		TargetGuide.Guide guide = new TargetGuide.Guide();
		guide.setStage(stage);
		return guide.itemsAt(stage.getStages().get(stage.indexFor(at))).stream().filter(i -> "Rune essence".equals(i.getName())).map(TargetGuide.GuideItem::getCount).collect(java.util.stream.Collectors.toList());
	}

	@Test
	public void traibornTellsHowManyBonesHeNeeds()
	{
		TargetStages.Stage demon = stage("S3-03");
		QuestCount.Var bones = demon.getCounts().get(0).getVars().get(0);
		assertEquals(Integer.valueOf(15), bones.heard("Wizard Traiborn|I still need 15 more."));
		assertEquals(Integer.valueOf(7), bones.heard("Wizard Traiborn|I still need7 more."));
		assertNull(bones.heard("Wizard Traiborn|How are you doing finding bones?"));
		demon.count(v -> 15);
		assertEquals("Bring Traiborn 15 bones (can be in parts)", line(demon, 2, "talkToTraiborn"));
		demon.count(v -> -1);
		assertEquals("Bring Traiborn 25 bones (can be in parts)", line(demon, 2, "talkToTraiborn"));
	}

	@Test
	public void eightOfTwentyBallsLeftNeedEightWool()
	{
		int ball = 1759, wool = 1737, shears = 1735;
		QhMachine machine = QhMachine.all().get("S1-04");
		QhFakeGame game = new QhFakeGame().give(shears, 1).give(wool, 8);
		game.varps.put(179, 1);
		assertEquals("a full bag is spun first", "climbStairsUp", machine.resolve(1, game, new QhMachine.Session()).getLeaf());
		game.self.put("free", 5);
		assertEquals("shearSheep", machine.resolve(1, game, new QhMachine.Session()).getLeaf());
		game.varps.put(179, 13);
		assertEquals("climbStairsUp", machine.resolve(13, game, new QhMachine.Session()).getLeaf());
		assertEquals("turnInBalls", machine.resolve(13, new QhFakeGame().give(ball, 8), new QhMachine.Session()).getLeaf());
	}

	@Test
	public void onlyRealVariablesAreRead()
	{
		assertFalse(bad("[{\"varp\":179},{\"varbit\":365},{\"said\":\"I still need\"}]"));
		for (String json : List.of("[]", "[{}]", "[{\"varp\":-1}]", "[{\"varbit\":100001}]", "[{\"said\":\"\"}]", "[null]"))
		{
			assertTrue(json, bad(json));
		}
	}

	private static boolean bad(String json)
	{
		return QuestCount.Var.bad(new Gson().fromJson(json, new TypeToken<List<QuestCount.Var>>() { }.getType()));
	}

	@Test
	public void aContractNamesItsCustomer()
	{
		QuestCount.Assigned v = new com.google.gson.Gson().fromJson("{\"said\":\"Go see \",\"until\":\"You have completed\",\"names\":[\"Jess\",\"Barbara\"]}", QuestCount.Assigned.class);
		assertFalse(QuestCount.Var.bad(List.of(v)));
		assertEquals(Integer.valueOf(2), v.heard("Amy|Please could you go see Barbara, south of Hosidius? You can get another job once you have furnished her home."));
		assertEquals(Integer.valueOf(1), v.heard("You're currently on an Adept Contract. Go see Jess, upstairs. You can get another job once you have furnished her home."));
		assertEquals(Integer.valueOf(0), v.heard("You have completed 12 contracts with a total of 34 points."));
		assertNull(v.heard("Barbara|Thank you so much!"));
	}
}
