package com.osrspath.bridge;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;

import com.google.gson.Gson;
import org.junit.Test;

public class BagArrowTest
{
	private static TargetNeeds.BagFull full(String json)
	{
		return new Gson().fromJson(json, TargetNeeds.BagFull.class);
	}

	private final TargetNeeds.BagFull bank = full("{\"label\":\"Port Sarim Deposit Box\",\"x\":3029,\"y\":3210,\"plane\":0}");

	@Test
	public void aFullBagLeadsToTheBankAndBack()
	{
		BagArrow a = new BagArrow();
		assertNull("a slot is free", a.update(bank, 27, null));
		NavTarget go = a.update(bank, 28, null);
		assertEquals("Port Sarim Deposit Box (bag full)", go.getLabel());
		assertEquals(3029, go.getX());
		assertSame("it stays while the bag is full", go, a.update(bank, 28, go));
		assertNull("it ended at the bank and does not start again", a.update(bank, 28, null));
		assertNull("deposited", a.update(bank, 1, null));
		assertNotNull("the next full bag", a.update(bank, 28, null));
	}

	@Test
	public void aFreeSlotOrAnotherStepEndsIt()
	{
		BagArrow a = new BagArrow();
		NavTarget go = a.update(bank, 28, null);
		assertNull(a.update(bank, 27, go));
		go = a.update(bank, 28, null);
		assertNull(a.update(null, 28, go));
	}

	@Test
	public void aBoatOnTheWayIsTheFirstStop()
	{
		BagArrow a = new BagArrow();
		TargetNeeds.BagFull box = full("{\"label\":\"Port Sarim Deposit Box\",\"x\":3029,\"y\":3210,\"plane\":0,\"via\":{\"label\":\"Musa Point, Karamja\",\"x\":2950,\"y\":3151,\"plane\":0}}");
		assertNull(box.problem());
		NavTarget dock = a.update(box, 28, null);
		assertEquals("Musa Point, Karamja (bag full)", dock.getLabel());
		assertSame(dock, a.update(box, 28, dock));
		assertEquals("at the dock", "Port Sarim Deposit Box (bag full)", a.update(box, 28, null).getLabel());
		assertNull(a.update(box, 28, null));
	}

	@Test
	public void aPlaceThePlayerChoseStays()
	{
		BagArrow a = new BagArrow();
		NavTarget own = new NavTarget();
		assertSame(own, a.update(bank, 28, own));
		assertSame(own, a.update(bank, 5, own));
	}

	@Test
	public void aDroppedCatchOnlySaysSo()
	{
		BagArrow a = new BagArrow();
		assertNull(a.update(full("{\"label\":\"drop the ore\"}"), 28, null));
		assertEquals("drop the ore", a.getFull().getLabel());
		assertNull(full("{\"label\":\"drop the ore\"}").problem());
		assertNotNull(full("{\"label\":\"\"}").problem());
		assertNotNull(full("{\"label\":\"Bank\",\"x\":-1,\"y\":5}").problem());
	}
}
