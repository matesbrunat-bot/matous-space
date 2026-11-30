"use strict";

const angleInput = document.querySelector("#probe-angle");
const angleLabel = document.querySelector("#angle-label");
const speedLabel = document.querySelector("#probe-speed");
const probePoint = document.querySelector("#probe-point");
const speedFormat = new Intl.NumberFormat("cs-CZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function showProbe() {
  const degrees = angleInput.valueAsNumber;
  const radians = degrees * Math.PI / 180;
  // The 1080 × 720 illustration has a centered cylinder of radius 151.2 px.
  probePoint.style.left = (50 - 14 * Math.cos(radians)) + "%";
  probePoint.style.top = (50 - 21 * Math.sin(radians)) + "%";
  angleLabel.value = degrees + "°";
  const relativeSpeed = 2 * Math.abs(Math.sin(radians));
  speedLabel.textContent = speedFormat.format(relativeSpeed) + " × U";
  angleInput.setAttribute("aria-valuetext", degrees + "°, rychlost " + speedLabel.textContent);
}

angleInput.addEventListener("input", showProbe);
showProbe();
document.querySelector(".probe").hidden = false;
