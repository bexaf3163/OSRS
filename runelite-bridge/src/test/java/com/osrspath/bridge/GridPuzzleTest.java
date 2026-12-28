package com.osrspath.bridge;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.List;
import java.util.Random;
import org.junit.Test;

/** The tiles a puzzle window still needs: Icthlarin's gold door and the power grid of The Forsaken Tower. */
public class GridPuzzleTest
{
	private static final GridPuzzle DOOR = GridPuzzle.parse("420 147.4 1111111111111111111111111 5");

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
			java.util.Arrays.fill(board, 1);
			int made = random.nextInt(12);
			for (int i = 0; i < made; i++)
			{
				click(board, random.nextInt(25));
			}
			List<int[]> todo = DOOR.buttons(v -> board[v - 420]);
			assertTrue(todo.size() + " clicks for " + made, todo.size() <= made);
			for (int[] b : todo)
			{
				int left = DOOR.buttons(v -> board[v - 420]).size();
				click(board, b[1] - 4);
				assertEquals("one frame less with each click", left - 1, DOOR.buttons(v -> board[v - 420]).size());
			}
			assertEquals(25, java.util.Arrays.stream(board).sum());
		}
	}

	@Test
	public void aBoardNoClickSolvesHasNoFrames()
	{
		assertTrue(DOOR.buttons(v -> v == 420 ? 0 : 1).isEmpty());
	}

	@Test
	public void thePowerGridFramesItsWrongTiles()
	{
		GridPuzzle grid = GridPuzzle.parse("7811 624.2.0 0144");
		int[] now = {0, 3, 2, 1};
		List<int[]> todo = grid.buttons(v -> now[v - 7811]);
		assertEquals(2, todo.size());
		assertArrayEquals(new int[]{624, 2, 1}, todo.get(0));
		assertArrayEquals("a straight pipe fits both ways", new int[]{624, 2, 3}, todo.get(1));
		assertTrue(grid.reads(7814));
		assertTrue(!grid.reads(7815));
	}

	@Test
	public void aBadTextIsRefused()
	{
		assertNull(GridPuzzle.parse("420 147 111"));
		assertNull(GridPuzzle.parse("420 147.4 119"));
	}
}
