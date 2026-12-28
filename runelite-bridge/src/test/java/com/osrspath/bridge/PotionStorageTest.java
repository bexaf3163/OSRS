package com.osrspath.bridge;

import static org.junit.Assert.assertEquals;

import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.Test;

public class PotionStorageTest
{
	@Test
	public void dosesAreCountedAsPotions()
	{
		Map<Integer, Integer> out = new LinkedHashMap<>();
		PotionStorage.add(out, 11, 4, dose -> 100 + dose);
		assertEquals("2 full ones and one of 3 doses", Map.of(104, 2, 103, 1), out);
		PotionStorage.add(out, 4, 4, dose -> 100 + dose);
		assertEquals(Map.of(104, 3, 103, 1), out);
		// An unfinished potion has one size.
		PotionStorage.add(out, 7, 1, dose -> 200 + dose);
		assertEquals(Integer.valueOf(7), out.get(201));
	}
}
