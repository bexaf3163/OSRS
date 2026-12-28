package com.osrspath.bridge;

import java.util.Arrays;
import java.util.Locale;
import java.util.stream.Collectors;
import net.runelite.api.Client;
import net.runelite.api.Player;
import net.runelite.client.config.RuneScapeProfileType;

/**
 * Leagues, Deadman and speedrun worlds hold another save under the same name: other levels, quests and items. The app would have
 * written them into the usual character, so there the name carries the kind of world and gets a profile of its own.
 */
final class OtherSave
{
	private static String suffix = "";

	private OtherSave()
	{
	}

	/** At each login: the world type is known then. */
	static void read(Client client)
	{
		suffix = suffix(RuneScapeProfileType.getCurrent(client));
	}

	/** " (Raging Echoes League)"; empty for the usual save. */
	static String suffix(RuneScapeProfileType type)
	{
		return type == RuneScapeProfileType.STANDARD ? "" : Arrays.stream(type.name().split("_"))
			.map(w -> w.charAt(0) + w.substring(1).toLowerCase(Locale.ROOT)).collect(Collectors.joining(" ", " (", ")"));
	}

	static String nameOf(Player me)
	{
		String name = me.getName();
		return name == null || suffix.isEmpty() ? name : name + suffix;
	}
}
