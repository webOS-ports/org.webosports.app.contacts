/* SearchField.js - the search row under the list's tabs - org.webosports.app.contacts */

// The legacy list's search: a full-width row of its own under the tabs,
// with the magnifier at its right end (contactsui's .contacts-search), and
// left of it the filter button (which contacts to show: on WhatsApp, with a
// phone number, ...), blue while a filter is on.
var
	kind = require('enyo/kind'),
	Control = require('enyo/Control'),
	Input = require('enyo/Input'),
	$L = require('enyo/i18n').$L;

module.exports = kind({
	name: "SearchField",
	kind: Control,
	classes: "contacts-search",
	published: {
		placeholder: "",
		value: "",
		filtered: false   // a filter is on: the filter button is blue
	},
	events: {
		onFilterTap: ""
	},
	bindings: [
		{from: "placeholder", to: "$.input.placeholder"},
		{from: "value", to: "$.input.value", oneWay: false}
	],
	components: [
		{name: "input", kind: Input, classes: "contacts-search-input", attributes: {autocomplete: "off"}},
		{name: "filter", classes: "contacts-search-filter", ontap: "filterTap",
			attributes: {role: "button", "aria-haspopup": "listbox", "aria-label": $L("Filter")}},
		// The magnifier while empty; with text, the legacy clear button.
		{name: "icon", classes: "contacts-search-icon"},
		{name: "clear", classes: "contacts-search-clear", showing: false, ontap: "clearTap"}
	],
	valueChanged: function () {
		var empty = !this.value;
		this.$.icon.set("showing", empty);
		this.$.clear.set("showing", !empty);
	},
	create: function () {
		this.inherited(arguments);
		this.filteredChanged();
	},
	filteredChanged: function () {
		this.$.filter.addRemoveClass("on", !!this.filtered);
		this.$.filter.setAttribute("aria-pressed", this.filtered ? "true" : "false");
	},
	//* The filter button's box: the menu opens next to it.
	filterRect: function () {
		var node = this.$.filter.hasNode();
		return node ? node.getBoundingClientRect() : null;
	},
	filterTap: function () {
		this.doFilterTap();
		return true;
	},
	clearTap: function () {
		this.set("value", "");
		return true;
	},
	focus: function () {
		this.$.input.focus();
	},
	blur: function () {
		this.$.input.blur();
	}
});
