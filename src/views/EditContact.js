// EditContact.js - Edit or add a contact - org.webosports.app.contacts
// Copyright © 2015-2016 P. Douglas Reeder <reeder.29@gmail.com> under the MIT License
//
// Edits the contacts behind a person, never the person's merged values:
// src/util/contactEdit.js decides which contact each change goes to, and
// src/data/saveEdit.js writes it.

var
	kind = require('enyo/kind'),
	Control = require('enyo/Control'),
	Select = require('./LegacySelect'),
	Option = require('enyo/Option'),
	Image = require('enyo/Image'),
	Scroller = require('enyo/Scroller'),
	FittableRows = require('layout/FittableRows'),
	Toolbar = require('onyx/Toolbar'),
	InputDecorator = require('onyx/InputDecorator'),
	Input = require('onyx/Input'),
	TextArea = require('onyx/TextArea'),
	Groupbox = require('onyx/Groupbox'),
	Button = require('onyx/Button'),
	Popup = require('onyx/Popup'),
	names = require('../util/names'),
	labels = require('../util/labels'),
	accountRules = require('../util/accountRules'),
	contactEdit = require('../util/contactEdit'),
	accounts = require('../data/accounts'),
	prefs = require('../data/prefs'),
	services = require('../data/services'),
	saveEdit = require('../data/saveEdit'),
	persons = require('../data/persons'),
	choose = require('./choose'),
	ConfirmDialog = require('./ConfirmDialog'),
	DateField = require('./DateField'),
	$L = require('enyo/i18n').$L;

var ADDRESS_PARTS = [
	{key: "streetAddress", hint: $L("Street")},
	{key: "locality", hint: $L("City")},
	{key: "region", hint: $L("State / region")},
	{key: "postalCode", hint: $L("Postal code")},
	{key: "country", hint: $L("Country")}
];


var FIELD_INFO = {
	phoneNumbers: {hint: $L("New Phone Number"), inputType: "tel"},
	emails: {hint: $L("New Email Address"), inputType: "email"},
	ims: {hint: $L("New IM Address"), inputType: "text"},
	addresses: {hint: $L("New Address")},
	urls: {hint: $L("New URL"), inputType: "url"},
	relations: {hint: $L("New relation"), inputType: "text"},
	notes: {hint: $L("New note")}
};

/** One entry of a list field: its inputs, its type, and where it is stored. */
var EditRow = kind({
	name: "EditRow",
	kind: Control,
	classes: "edit-row flex-row",
	published: {
		field: "",
		row: null,              // {contactId, readOnly, entry, original, icon, accountName}
		isNew: false,           // the empty row at the end of a group
		contactChoices: null,   // [{_id, label}] the contacts a new entry can go to
		showAccount: false
	},
	events: {
		onRowStarted: "",
		onRowRemove: ""
	},
	create: function () {
		this.inherited(arguments);
		var field = this.field, row = this.row, entry = row.entry || {}, info = FIELD_INFO[field];
		var disabled = !!row.readOnly;
		this.addRemoveClass("read-only", disabled);
		this.addRemoveClass("edit-row-new", this.isNew);   // the legacy "+" before it
		if (this.showAccount && !this.isNew) {
			this.createComponent({name: "accountIcon", kind: Image, classes: "edit-row-account flex-none",
				src: row.icon || "assets/contacts-by-webos.png", attributes: {title: row.accountName || ""}});
		}
		var inputs = this.createComponent({classes: "flex-auto edit-row-inputs"});
		if (field === "addresses") {
			ADDRESS_PARTS.forEach(function (inPart) {
				inputs.createComponent({kind: InputDecorator, classes: "edit-address-part", components: [
					{name: inPart.key, kind: Input, value: entry[inPart.key] || "", disabled: disabled,
						placeholder: this.isNew && inPart.key === "streetAddress" ? info.hint : inPart.hint,
						oninput: "inputChanged"}
				]}, {owner: this});
			}, this);
		} else if (field === "notes") {
			inputs.createComponent({kind: InputDecorator, components: [
				{name: "value", kind: TextArea, value: entry.value || "", disabled: disabled, placeholder: info.hint,
					oninput: "inputChanged"}
			]}, {owner: this});
		} else {
			inputs.createComponent({kind: InputDecorator, components: [
				{name: "value", kind: Input, type: info.inputType, value: entry.value || "", disabled: disabled,
					placeholder: info.hint, oninput: "inputChanged"}
			]}, {owner: this});
		}
		if (field !== "notes") {
			var type = entry.type || labels.defaultType(field);
			var types = this.createComponent({name: "type", kind: Select, classes: "edit-row-type flex-none", disabled: disabled});
			labels.choicesFor(field, type).forEach(function (inChoice) {
				types.createComponent({kind: Option, content: $L(inChoice.label), value: inChoice.value});
			});
			choose(types, type);
		}
		if (this.isNew && this.contactChoices && this.contactChoices.length > 1) {
			// Which of the person's contacts a new entry is stored in.
			var target = this.createComponent({name: "target", kind: Select, classes: "edit-row-target flex-none",
				attributes: {title: $L("Save in")}});
			this.contactChoices.forEach(function (inChoice) {
				target.createComponent({kind: Option, content: inChoice.label, value: inChoice._id});
			});
			choose(target, row.contactId || this.contactChoices[0]._id);
		}
		if (!disabled && !this.isNew) {
			this.addRemoveButton();
		}
	},
	addRemoveButton: function () {
		return this.createComponent({name: "remove", kind: Button, classes: "edit-row-remove flex-none", content: "×",
			attributes: {title: $L("Remove"), "aria-label": $L("Remove")}, ontap: "removeTap"});
	},
	inputChanged: function () {
		if (this.isNew) {
			this.isNew = false;
			this.removeClass("edit-row-new");
			this.addRemoveButton().render();
			this.doRowStarted();
		}
		return true;
	},
	removeTap: function () {
		this.doRowRemove();
		return true;
	},
	//* The row as edited, in contactEdit's terms.
	getRow: function () {
		var entry = {}, field = this.field;
		if (field === "addresses") {
			ADDRESS_PARTS.forEach(function (inPart) {
				entry[inPart.key] = this.$[inPart.key].get("value");
			}, this);
		} else {
			entry.value = this.$.value.get("value");
		}
		if (this.$.type) {
			entry.type = this.$.type.get("value");
		}
		var contactId = this.$.target ? this.$.target.get("value") : this.row.contactId;
		return {contactId: contactId || null, readOnly: !!this.row.readOnly, entry: entry, original: this.row.original || null};
	}
});

/** A list field: its rows, then an empty row for a new entry. */
var EditGroup = kind({
	name: "EditGroup",
	kind: Groupbox,
	classes: "edit-group",
	published: {
		field: ""
	},
	handlers: {
		onRowStarted: "rowStarted",
		onRowRemove: "rowRemove"
	},
	//* inRows from contactEdit.build(); inContext {showAccount, contactChoices, targetId}
	setRows: function (inRows, inContext) {
		this.context = inContext;
		this.destroyClientControls();
		inRows.forEach(function (inRow) {
			this.addRow(inRow, false);
		}, this);
		this.addEmptyRow();
		this.render();
	},
	addRow: function (inRow, inIsNew) {
		return this.createComponent({kind: EditRow, field: this.field, row: inRow, isNew: inIsNew,
			showAccount: this.context.showAccount, contactChoices: inIsNew ? this.context.contactChoices : null});
	},
	addEmptyRow: function () {
		return this.addRow({contactId: this.context.targetId, readOnly: false, entry: {}, original: null}, true);
	},
	rowStarted: function () {
		// Typing in the empty row made it an entry; a new empty row follows.
		this.addEmptyRow().render();
		return true;
	},
	rowRemove: function (inSender, inEvent) {
		inEvent.originator.destroy();
		return true;
	},
	getRows: function () {
		return this.getClientControls().filter(function (inRow) {
			return !!inRow.getRow;
		}).map(function (inRow) {
			return inRow.getRow();
		});
	}
});

/** the pane that's used for both adding & editing a contact */
module.exports = kind({
	name: "EditContact",
	kind: FittableRows,
	classes: "edit-contact",
	published: {
		title: ""
	},
	events: {
		onCancel: "",
		onSaved: "",    // {personId, isNew}
		onDeleted: ""   // {personId, gone}: gone when the person went with its contacts
	},
	components: [
		// The legacy edit-toolbar: light, the title in its middle, the
		// account a new contact goes to at its right.
		{name: "topToolbar", kind: Toolbar, classes: "legacy-toolbar edit-header", components: [
			{name: "titleText", classes: "edit-title", content: ""},
			{name: "accountBox", classes: "edit-account", showing: false, components: [
				{name: "accountIcon", kind: Image, classes: "edit-account-icon", src: "assets/contacts-by-webos.png"},
				{name: "accountSelect", kind: Select, classes: "edit-account-select", onchange: "accountChanged",
					attributes: {title: $L("Save in")}}
			]}
		]},
		{name: "scroller", kind: Scroller, fit: true, touch: true, horizontal: "hidden", components: [
			{classes: "edit-main", components: [
				{classes: "edit-top flex-row", components: [
					{classes: "flex-none edit-photo-col", components: [
						{classes: "avatar", components: [
							{name: "photo", kind: Image, sizing: "cover", classes: "img", src: "assets/bg_icon_favorite_img.png"},
							{classes: "mask"}
						]},
						// Takes effect on Save, like every other change here.
						{name: "removePhotoBtn", kind: Button, classes: "edit-remove-photo", content: $L("Remove Photo"),
							ontap: "removePhotoTap", showing: false}
					]},
					{kind: Groupbox, classes: "edit-top-groupbox flex-auto", components: [
						{kind: InputDecorator, classes: "flex-row edit-name-row", components: [
							{name: "nameInput", kind: Input, classes: "flex-auto", placeholder: $L("Name"),
								attributes: {inputmode: "latin-name"}},
							{name: "favoriteBtn", kind: Button, classes: "edit-favorite flex-none",
								ontap: "toggleFavorite", attributes: {title: $L("Favorite"), "aria-pressed": "false"}},
							{name: "nameDetailsBtn", kind: Button, classes: "edit-name-details flex-none", content: "…",
								ontap: "openNameDetails", attributes: {title: $L("Name details")}}
						]},
						{kind: InputDecorator, components: [
							{name: "nicknameInput", kind: Input, placeholder: $L("Nickname"), attributes: {inputmode: "latin-name"}}
						]},
						{kind: InputDecorator, components: [
							{name: "jobTitleInput", kind: Input, placeholder: $L("Job Title")}
						]},
						{kind: InputDecorator, components: [
							{name: "departmentInput", kind: Input, placeholder: $L("Department")}
						]},
						{kind: InputDecorator, components: [
							{name: "organizationInput", kind: Input, placeholder: $L("Company")}
						]}
					]}
				]},
				{name: "readOnlyNote", classes: "edit-note", showing: false},
				{name: "phoneNumbersGroup", kind: EditGroup, field: "phoneNumbers"},
				{name: "emailsGroup", kind: EditGroup, field: "emails"},
				{name: "imsGroup", kind: EditGroup, field: "ims"},
				{name: "addressesGroup", kind: EditGroup, field: "addresses"},
				{name: "urlsGroup", kind: EditGroup, field: "urls"},
				{name: "notesGroup", kind: EditGroup, field: "notes"},
				{kind: Groupbox, classes: "edit-dates", components: [
					{kind: InputDecorator, classes: "flex-row", components: [
						{content: $L("Birthday"), classes: "edit-label flex-none"},
						{name: "birthdayInput", kind: DateField, classes: "flex-auto",
							title: $L("Select Birthday"), removeText: $L("Remove Birthday")}
					]},
					{kind: InputDecorator, classes: "flex-row", components: [
						{content: $L("Anniversary"), classes: "edit-label flex-none"},
						{name: "anniversaryInput", kind: DateField, classes: "flex-auto",
							title: $L("Select Anniversary"), removeText: $L("Remove Anniversary")}
					]}
				]},
				{name: "relationsGroup", kind: EditGroup, field: "relations"},
				{name: "deleteBtn", kind: Button, classes: "onyx-negative edit-delete", content: $L("Delete Contact"),
					ontap: "deleteTap", showing: false},
				{style: "height: 1rem;"}   // the scroller cuts off the last item otherwise
			]}
		]},
		// Cancel (light) and Done (dark), side by side in the middle of a
		// light bar, as the legacy edit view.
		{name: "bottomToolbar", kind: Toolbar, classes: "legacy-toolbar legacy-footer edit-footer", components: [
			{name: "cancelBtn", kind: Button, content: $L("Cancel"), classes: "legacy-button edit-toolbar-button", ontap: "cancelTap"},
			{name: "doneBtn", kind: Button, content: $L("Done"), classes: "legacy-button legacy-button-dark edit-toolbar-button", ontap: "doneTap"}
		]},
		{name: "deleteConfirm", kind: ConfirmDialog},
		{name: "nameDetails", kind: Popup, classes: "edit-name-popup", centered: true, modal: true, floating: true,
			scrim: true, autoDismiss: false, components: [
				{content: $L("Name details"), classes: "edit-popup-title"},
				{kind: Groupbox, components: [
					{kind: InputDecorator, components: [{name: "prefixInput", kind: Input, placeholder: $L("Prefix")}]},
					{kind: InputDecorator, components: [{name: "givenInput", kind: Input, placeholder: $L("First name")}]},
					{kind: InputDecorator, components: [{name: "middleInput", kind: Input, placeholder: $L("Middle name")}]},
					{kind: InputDecorator, components: [{name: "familyInput", kind: Input, placeholder: $L("Last name")}]},
					{kind: InputDecorator, components: [{name: "suffixInput", kind: Input, placeholder: $L("Suffix")}]}
				]},
				{classes: "flex-row edit-popup-buttons", components: [
					{name: "nameDetailsCancel", kind: Button, content: $L("Cancel"), classes: "flex-auto", ontap: "closeNameDetails"},
					{name: "nameDetailsDone", kind: Button, content: $L("Done"), classes: "flex-auto onyx-affirmative", ontap: "saveNameDetails"}
				]}
			]}
	],

	/** Edits an existing person (a PersonModel or a person record). */
	editPerson: function (inPerson) {
		var person = inPerson && inPerson.raw ? inPerson.raw() : inPerson;
		this.state = null;
		this.set("title", $L("Edit Contact"));
		persons.contactsOf(person, this.bindSafely(function (inContacts) {
			this.whenReady(this.bindSafely(function () {
				this.start(person, inContacts, null);
			}));
		}), this.bindSafely(function (inError) {
			console.error("EditContact: cannot load the contacts:", inError.errorCode, inError.errorText);
			services.banner($L("Cannot load this contact"));
			this.doCancel();
		}));
	},

	/** Creates a new person, optionally starting from a contact record. */
	newPerson: function (inTemplate) {
		this.state = null;
		this.set("title", $L("Create New Contact"));
		this.whenReady(this.bindSafely(function () {
			this.start(null, [], inTemplate || null);
		}));
	},

	whenReady: function (inFn) {
		accounts.whenReady(function () {
			prefs.whenReady(inFn);
		});
	},

	titleChanged: function () {
		this.$.titleText.set("content", this.title);
	},

	start: function (inPerson, inContacts, inTemplate) {
		var photos = (inPerson && inPerson.photos) || {};
		this.$.photo.set("src", photos.bigPhotoPath || photos.squarePhotoPath || "assets/bg_icon_favorite_img.png");
		this.contacts = inContacts;
		this.photoRemoved = false;
		this.state = contactEdit.build(inPerson, inContacts, accounts.list, prefs.get("defaultAccountId"), inTemplate);
		this.saving = false;
		this.$.deleteBtn.set("showing", !this.state.isNew);
		this.$.removePhotoBtn.set("showing", contactEdit.canRemovePhoto(this.state, inContacts));
		this.renderState();
		this.$.scroller.scrollToTop();
	},

	renderState: function () {
		var state = this.state, single = state.single;
		this.editName = JSON.parse(JSON.stringify(single.name));
		this.shownName = names.format(this.editName);
		this.$.nameInput.set("value", this.shownName);
		this.$.nicknameInput.set("value", single.nickname);
		this.$.jobTitleInput.set("value", single.organization.title);
		this.$.departmentInput.set("value", single.organization.department);
		this.$.organizationInput.set("value", single.organization.name);
		this.$.birthdayInput.set("value", single.birthday || "");
		this.$.anniversaryInput.set("value", single.anniversary || "");
		this.favorite = state.favorite;
		this.favoriteChanged();
		this.renderAccountPicker();

		var editable = state.contacts.filter(function (inC) { return !inC.readOnly; });
		var context = {
			showAccount: state.contacts.length > 1,
			targetId: state.targetId,
			contactChoices: editable.map(function (inC) {
				return {_id: inC._id, label: inC.accountName || $L("Contact")};
			})
		};
		var contactsById = {};
		state.contacts.forEach(function (inC) { contactsById[inC._id] = inC; });
		contactEdit.LIST_FIELDS.forEach(function (inField) {
			var rows = state.lists[inField].map(function (inRow) {
				var c = contactsById[inRow.contactId] || {};
				return {contactId: inRow.contactId, readOnly: inRow.readOnly, entry: inRow.entry, original: inRow.original,
					icon: c.icon, accountName: c.accountName};
			});
			this.$[inField + "Group"].setRows(rows, context);
		}, this);

		var note = "";
		if (!state.isNew && !state.targetId) {
			note = $L("This contact's accounts cannot be changed here. Your changes are saved in a new linked profile.");
		} else if (state.contacts.some(function (inC) { return inC.readOnly; })) {
			note = $L("Grayed entries come from accounts that cannot be changed here.");
		}
		this.$.readOnlyNote.set("content", note);
		this.$.readOnlyNote.set("showing", !!note);
	},


	renderAccountPicker: function () {
		var state = this.state, select = this.$.accountSelect;
		var writable = state.isNew ? accountRules.writableAccounts(accounts.list) : [];
		this.writable = writable;
		this.$.accountBox.set("showing", writable.length > 0);
		if (!writable.length) {
			return;
		}
		select.destroyClientControls();
		writable.forEach(function (inAccount) {
			select.createComponent({kind: Option, content: inAccount.label, value: inAccount.accountId});
		});
		select.render();
		if (state.newAccount) {
			choose(select, state.newAccount.accountId);
			this.$.accountIcon.set("src", state.newAccount.icon || "assets/contacts-by-webos.png");
		}
	},
	accountChanged: function () {
		var id = this.$.accountSelect.get("value");
		var account = this.writable.filter(function (inA) { return inA.accountId === id; })[0];
		if (account) {
			this.state.newAccount = account;
			this.$.accountIcon.set("src", account.icon || "assets/contacts-by-webos.png");
		}
		return true;
	},

	toggleFavorite: function () {
		this.favorite = !this.favorite;
		this.favoriteChanged();
		return true;
	},
	favoriteChanged: function () {
		this.$.favoriteBtn.addRemoveClass("active", !!this.favorite);
		this.$.favoriteBtn.setAttribute("aria-pressed", this.favorite ? "true" : "false");
	},

	// The name as structured parts: those loaded (or set in the details
	// popup) while the one-line name still shows them, else what it parses to.
	// So an untouched name keeps a middle name the line cannot tell apart.
	currentName: function () {
		var text = this.$.nameInput.get("value") || "";
		if (text.trim() === this.shownName.trim()) {
			return this.editName;
		}
		return names.parse(text);
	},
	openNameDetails: function () {
		var n = this.currentName();
		this.$.prefixInput.set("value", n.honorificPrefix || "");
		this.$.givenInput.set("value", n.givenName || "");
		this.$.middleInput.set("value", n.middleName || "");
		this.$.familyInput.set("value", n.familyName || "");
		this.$.suffixInput.set("value", n.honorificSuffix || "");
		this.$.nameDetails.show();
		return true;
	},
	closeNameDetails: function () {
		this.$.nameDetails.hide();
		return true;
	},
	saveNameDetails: function () {
		this.editName = {
			honorificPrefix: this.$.prefixInput.get("value").trim(),
			givenName: this.$.givenInput.get("value").trim(),
			middleName: this.$.middleInput.get("value").trim(),
			familyName: this.$.familyInput.get("value").trim(),
			honorificSuffix: this.$.suffixInput.get("value").trim()
		};
		this.shownName = names.format(this.editName);
		this.$.nameInput.set("value", this.shownName);
		this.$.nameDetails.hide();
		return true;
	},

	removePhotoTap: function () {
		this.photoRemoved = true;
		this.$.photo.set("src", "assets/bg_icon_favorite_img.png");
		this.$.removePhotoBtn.hide();
		return true;
	},

	// As the legacy Delete: contacts of read-only accounts stay, the
	// dialog says so, and offers to delete the others.
	deleteTap: function () {
		if (!this.state || this.state.isNew || this.saving) {
			return true;
		}
		var state = this.state, plan = accountRules.deletePlan(this.contacts, accounts.list);
		var readOnlyName = plan.readOnlyName || $L("Read-only");
		var go = this.bindSafely(function () {
			this.saving = true;
			saveEdit.deletePerson(state.personId, plan, this.bindSafely(function (inError) {
				this.saving = false;
				if (inError) {
					services.banner($L("Could not delete the contact") +
						(inError.errorCode !== undefined ? " (" + inError.errorCode + ")" : ""));
					return;
				}
				this.state = null;
				this.doDeleted({personId: state.personId, gone: plan.action !== "others"});
			}));
		});
		switch (plan.action) {
		case "none":
			this.$.deleteConfirm.ask($L("{type} profiles cannot be deleted.").replace("{type}", readOnlyName));
			break;
		case "others":
			this.$.deleteConfirm.ask($L("{type} profiles cannot be deleted. Delete all other profiles?").replace("{type}", readOnlyName),
				go, $L("Delete other profiles"), null, true);
			break;
		default:
			this.$.deleteConfirm.ask($L("Delete {name}?").replace("{name}", names.format(state.single.name) || $L("this contact")),
				go, plan.action === "all" && this.contacts.length > 1 ? $L("Delete All Profiles") : $L("Delete"), null, true);
		}
		return true;
	},

	cancelTap: function () {
		this.$.deleteConfirm.hide();
		this.$.nameDetails.hide();
		this.$.birthdayInput.$.dialog.hide();
		this.$.anniversaryInput.$.dialog.hide();
		this.state = null;
		this.doCancel();
		return true;
	},

	// What the user has in front of them, in contactEdit's terms.
	edited: function () {
		var lists = {};
		contactEdit.LIST_FIELDS.forEach(function (inField) {
			lists[inField] = this.$[inField + "Group"].getRows();
		}, this);
		return {
			favorite: !!this.favorite,
			single: {
				name: this.currentName(),
				nickname: this.$.nicknameInput.get("value") || "",
				organization: {
					title: this.$.jobTitleInput.get("value") || "",
					department: this.$.departmentInput.get("value") || "",
					name: this.$.organizationInput.get("value") || ""
				},
				birthday: this.$.birthdayInput.get("value") || "",
				anniversary: this.$.anniversaryInput.get("value") || ""
			},
			lists: lists,
			removePhoto: !!this.photoRemoved
		};
	},

	doneTap: function () {
		if (!this.state || this.saving) {
			return true;
		}
		var state = this.state, edited = this.edited();
		var badDate = ["birthday", "anniversary"].some(function (inKey) {
			var value = edited.single[inKey].trim();
			return value !== state.single[inKey].trim() && !contactEdit.isValidDate(value);
		});
		if (badDate) {
			services.banner($L("Write dates as YYYY-MM-DD"));
			return true;
		}
		var plan = contactEdit.plan(state, this.contacts, edited);
		if (state.isNew && isEmptyContact(plan.create)) {
			services.banner($L("Type a name or a number first"));
			return true;
		}
		this.saving = true;
		this.$.nameDetails.hide();
		saveEdit.run(state, plan, this.bindSafely(function (inPersonId, inError) {
			this.saving = false;
			if (inError) {
				services.banner((inError.sim && simMessage(inError.errorCode)) || ($L("Could not save the contact") +
					(inError.errorCode !== undefined ? " (" + inError.errorCode + ")" : "")));
				return;
			}
			this.state = null;
			this.doSaved({personId: inPersonId, isNew: state.isNew});
		}));
		return true;
	}
});

/**
	What a SIM that refused a write says, by com.palm.service.contacts.sim's
	errorCode; "" for the others, which get the general message.
*/
function simMessage(inCode) {
	switch (inCode) {
	case 2: return $L("The SIM is not ready");
	case 6: return $L("The name is too long for the SIM");
	case 7: return $L("The number is too long for the SIM");
	case 8: return $L("The name and the number are too long for the SIM");
	case 12: return $L("This contact is on another SIM");
	case 13: return $L("The SIM is full");
	case 18: return $L("The SIM cannot store this number");
	default: return "";
	}
}

//* True when a new contact holds nothing worth saving.
function isEmptyContact(inContact) {
	if (!inContact) {
		return true;
	}
	return !names.format(inContact.name) && !inContact.nickname &&
		!(inContact.organizations && inContact.organizations.length) &&
		contactEdit.LIST_FIELDS.every(function (inF) {
			var v = inContact[inF === "notes" ? "note" : inF];
			return !v || !v.length;
		});
}
