import os
import sys
import json
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright

BASE_URL = os.environ.get("BASE_URL", "http://127.0.0.1:8088")
SCREENSHOT_DIR = Path(os.environ.get("SCREENSHOT_DIR", "/tmp/poe2_e2e_screenshots"))
SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)

async def run_e2e():
    console_errors = []
    page_errors = []
    
    print(f"[*] Starting Playwright E2E test against {BASE_URL}...")
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(viewport={"width": 1440, "height": 960})
        page = await context.new_page()

        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda err: page_errors.append(str(err)))

        # 1. Navigate to #builds
        target_url = f"{BASE_URL}/#builds"
        print(f"[*] Navigating to {target_url}...")
        await page.goto(target_url, wait_until="networkidle")

        # Wait for build selector and root containers to mount
        print("[*] Waiting for build views to render...")
        await page.wait_for_selector("#build-equipment-root", timeout=10000)
        await page.wait_for_selector("#build-skills-root", timeout=10000)
        await page.wait_for_selector("#build-passive-tree-root", timeout=10000)

        # Give modules a moment to execute render logic
        await page.wait_for_timeout(2000)

        # --- EQUIPMENT TESTS ---
        print("[*] Running Equipment tests...")
        eq_root = page.locator("#build-equipment-root")
        
        # Verify <img> elements loaded cleanly
        images = eq_root.locator("img")
        img_count = await images.count()
        print(f"    - Found {img_count} item images in equipment paper-doll.")
        for i in range(img_count):
            img = images.nth(i)
            complete = await img.evaluate("el => el.complete && el.naturalWidth > 0")
            src = await img.get_attribute("src")
            if not complete:
                raise AssertionError(f"Equipment image {i} ({src}) failed to load properly!")

        # Take screenshot 01
        shot1 = SCREENSHOT_DIR / "01_equipment_paperdoll.png"
        await eq_root.screenshot(path=str(shot1))
        print(f"    - Saved equipment screenshot: {shot1}")

        # Click Weapon Set II
        weapon_set_btn = eq_root.locator("button", has_text="Weapon Set II")
        if await weapon_set_btn.count() > 0:
            await weapon_set_btn.click()
            await page.wait_for_timeout(500)
            earthbound_text = eq_root.locator("text=Earthbound")
            assert await earthbound_text.count() > 0, "Earthbound did not appear when switching to Weapon Set II!"
            print("    - Successfully switched to Weapon Set II and verified Earthbound.")
            
            # Switch back to I
            weapon_set_i_btn = eq_root.locator("button", has_text="Weapon Set I")
            await weapon_set_i_btn.click()
            await page.wait_for_timeout(500)

        # Click Variant / Stat Priority tab if present
        variant_btn = eq_root.locator("button", has_text="Mid-End Game")
        if await variant_btn.count() > 0:
            await variant_btn.click()
            await page.wait_for_timeout(500)
            print("    - Switched build variant to Mid-End Game.")

        stat_pri_tab = eq_root.locator("button", has_text="Stat Priority")
        if await stat_pri_tab.count() > 0:
            await stat_pri_tab.click()
            await page.wait_for_timeout(500)
            print("    - Switched to Stat Priority tab.")

        # Hover/click an item slot (e.g. Lifesprig or Ghostwrithe)
        item_slot = eq_root.locator("text=Lifesprig").first
        if await item_slot.count() > 0:
            await item_slot.hover()
            await page.wait_for_timeout(300)
            print("    - Hovered over Lifesprig slot.")

        # --- SKILLS TESTS ---
        print("[*] Running Skills tests...")
        skills_root = page.locator("#build-skills-root")
        
        skill_images = skills_root.locator("img")
        s_img_count = await skill_images.count()
        print(f"    - Found {s_img_count} skill/support gem icons.")
        for i in range(s_img_count):
            img = skill_images.nth(i)
            complete = await img.evaluate("el => el.complete && el.naturalWidth > 0")
            if not complete:
                print(f"    - Warning: skill image {i} not fully loaded.")

        shot2 = SCREENSHOT_DIR / "02_skills_gem_order.png"
        await skills_root.screenshot(path=str(shot2))
        print(f"    - Saved skills screenshot: {shot2}")

        # Toggle Gem Order switch if present
        toggle_btn = skills_root.locator("button", has_text="Gem Order").first
        if await toggle_btn.count() > 0:
            await toggle_btn.click()
            await page.wait_for_timeout(300)
            await toggle_btn.click()
            await page.wait_for_timeout(300)
            print("    - Toggled Gem Order view.")

        # --- PASSIVE TREE TESTS ---
        print("[*] Running Passive Skill Tree tests...")
        tree_root = page.locator("#build-passive-tree-root")
        
        # Verify canvas exists and has dimensions > 400
        canvas = tree_root.locator("canvas").first
        assert await canvas.count() > 0, "Passive tree canvas not found!"
        box = await canvas.bounding_box()
        assert box and box["width"] > 400 and box["height"] > 400, f"Canvas dimensions too small: {box}"
        print(f"    - Canvas dimensions verified: {box['width']}x{box['height']}")

        # Verify leveling path steps >= 10
        steps_list = tree_root.locator("#steps-list-el > *")
        step_count = await steps_list.count()
        print(f"    - Found {step_count} leveling path steps in tree sidebar.")
        assert step_count >= 10, f"Expected at least 10 leveling steps, found {step_count}"

        # Click Step 6 -> Next to Step 7 -> Step 14 full glowing path
        await tree_root.locator('#steps-list-el .step-item[data-step="6"]').click()
        await page.wait_for_timeout(200)
        await tree_root.locator("#next-step-btn").click()
        await page.wait_for_timeout(200)
        await tree_root.locator('#steps-list-el .step-item[data-step="14"]').click()
        await page.wait_for_timeout(400)
        print("    - Tested interactive step navigation (Step 6 -> 7 -> 14) on passive skill tree.")

        shot3 = SCREENSHOT_DIR / "03_passive_tree_interactive.png"
        await tree_root.screenshot(path=str(shot3))
        print(f"    - Saved passive tree screenshot: {shot3}")

        # --- RAG TAB SMOKE CHECK ---
        print("[*] Running RAG tab smoke check...")
        rag_tab_btn = page.locator("#tab-rag")
        await rag_tab_btn.click()
        await page.wait_for_timeout(500)

        search_input = page.locator("#search-query")
        await search_input.fill("Chaos Inoculation")
        search_btn = page.locator("button", has_text="Keresés").first
        await search_btn.click()

        # Wait for search results
        await page.wait_for_selector("#search-results-container div", timeout=10000)
        print("    - RAG search executed successfully.")

        await browser.close()

    print("\n==============================")
    print("E2E Test Execution Summary:")
    print(f" - Console Errors: {len(console_errors)}")
    print(f" - Page Errors: {len(page_errors)}")
    print("==============================\n")

    if console_errors:
        print("Console Errors captured:")
        for err in console_errors:
            print(f"  * {err}")

    if page_errors:
        print("Page Errors captured:")
        for err in page_errors:
            print(f"  * {err}")

    assert len(console_errors) == 0, f"Found {len(console_errors)} console errors!"
    assert len(page_errors) == 0, f"Found {len(page_errors)} page errors!"

    summary_data = {
        "status": "PASS",
        "screenshots": [str(SCREENSHOT_DIR / "01_equipment_paperdoll.png"), str(SCREENSHOT_DIR / "02_skills_gem_order.png"), str(SCREENSHOT_DIR / "03_passive_tree_interactive.png")],
        "console_errors": len(console_errors),
        "page_errors": len(page_errors)
    }
    print(json.dumps(summary_data, indent=2))

if __name__ == "__main__":
    asyncio.run(run_e2e())
