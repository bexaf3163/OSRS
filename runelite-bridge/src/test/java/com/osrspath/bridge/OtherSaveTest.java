package com.osrspath.bridge;

import net.runelite.client.config.RuneScapeProfileType;
import org.junit.Test;
import static org.junit.Assert.assertEquals;

public class OtherSaveTest
{
	@Test
	public void aLeagueIsAnotherCharacter()
	{
		assertEquals("", OtherSave.suffix(RuneScapeProfileType.STANDARD));
		assertEquals(" (Raging Echoes League)", OtherSave.suffix(RuneScapeProfileType.RAGING_ECHOES_LEAGUE));
	}
}
