package com.osrspath.bridge;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertNull;

import net.runelite.api.gameval.InterfaceID;
import org.junit.Test;

public class LampWindowTest
{
	private static int[] child(int component)
	{
		return new int[] {component >>> 16, component & 0xFFFF};
	}

	@Test
	public void theAdviceNamesTheSkill()
	{
		assertArrayEquals(child(InterfaceID.Xpreward.STRENGTH), LampWindow.button("rub it for 1,000 Strength XP"));
		assertArrayEquals(child(InterfaceID.Xpreward.SLAYER), LampWindow.button("Talk to Oziach. Then take the XP reward in Slayer."));
		assertArrayEquals(child(InterfaceID.Xpreward.HUNTER), LampWindow.button("Then take the XP reward in 10,000 Hunter and 5,000 Attack."));
		assertNull(LampWindow.button("rub it for XP in any skill"));
	}
}
