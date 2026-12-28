package com.osrspath.bridge;

import java.util.Arrays;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import net.runelite.api.gameval.InterfaceID;

/** The skill window of an XP lamp or a quest reward: the button of the skill the advice names (since 2.324.0). */
final class LampWindow
{
	/** "rub it for 1,000 Strength XP" of a lamp, "Then take the XP reward in 10,000 Slayer" of a quest's last line. */
	private static final Pattern SKILL = Pattern.compile("([A-Z][a-z]+) XP|XP reward in (?:[\\d,]+ )?([A-Z][a-z]+)");
	/** In the order of the buttons, from InterfaceID.Xpreward.ATTACK. */
	private static final List<String> SKILLS = Arrays.asList("Attack", "Strength", "Ranged", "Magic", "Defence", "Sailing", "Hitpoints", "Prayer", "Agility", "Herblore", "Thieving",
		"Crafting", "Runecraft", "Slayer", "Farming", "Mining", "Smithing", "Fishing", "Cooking", "Firemaking", "Woodcutting", "Fletching", "Construction", "Hunter");

	private LampWindow()
	{
	}

	/** The skill the text names; "" for none. */
	static String skill(String text)
	{
		Matcher m = SKILL.matcher(text == null ? "" : text);
		String name = m.find() ? m.group(1) == null ? m.group(2) : m.group(1) : "";
		return SKILLS.contains(name) ? name : "";
	}

	/** The button as group.child; null when the text names no skill. */
	static int[] button(String text)
	{
		int at = SKILLS.indexOf(skill(text));
		return at < 0 ? null : new int[] {InterfaceID.XPREWARD, (InterfaceID.Xpreward.ATTACK & 0xFFFF) + at};
	}
}
