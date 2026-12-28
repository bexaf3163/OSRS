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
	public void anEmptyOrUnknownPlaceIsNoWord()
	{
		QuestTold told = new Gson().fromJson("{\"say\":\"x\",\"vars\":[{\"varbit\":1}],\"words\":[\"\",\"TIME\"]}", QuestTold.class);
		assertNull(told.picked(v -> 0));
		assertNull(told.picked(v -> 12));
		assertEquals(List.of("TIME"), told.picked(v -> 1));
	}
}
