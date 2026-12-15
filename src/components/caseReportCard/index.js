import React, { Component } from "react";
import { Button, Card, Checkbox, Space, Tooltip, message } from "antd";
import { MailOutlined } from "@ant-design/icons";
import { withTranslation } from "react-i18next";
import { getCurrentUserId, userAuthRepository } from "../../helpers/userAuth";
import {
  getCaseReviewStorageKey,
  readCaseReviewStatus,
  saveCaseReviewStatus,
} from "../../helpers/caseReviewStatus";

export class CaseReportCard extends Component {
  constructor(props) {
    super(props);
    const storageKey = this.getStorageKey();
    this.state = { storageKey, status: readCaseReviewStatus(storageKey) };
  }

  checkboxRef = React.createRef();

  getStorageKey = () => getCaseReviewStorageKey({
    ...this.props.record,
    userId: getCurrentUserId(),
  });

  restoreStatus = () => {
    const storageKey = this.getStorageKey();
    this.setState({ storageKey, status: readCaseReviewStatus(storageKey) });
  };

  componentDidMount() {
    userAuthRepository.emitter.on("userChanged", this.restoreStatus);
    window.addEventListener("storage", this.handleStorage);
    window.addEventListener("focus", this.restoreStatus);
    this.restoreStatus();
  }

  componentDidUpdate() {
    if (this.state.storageKey !== this.getStorageKey()) this.restoreStatus();
  }

  componentWillUnmount() {
    userAuthRepository.emitter.off("userChanged", this.restoreStatus);
    window.removeEventListener("storage", this.handleStorage);
    window.removeEventListener("focus", this.restoreStatus);
  }

  handleStorage = (event) => {
    if (!event.key || event.key === this.state.storageKey ||
      this.state.storageKey !== this.getStorageKey()) this.restoreStatus();
  };

  stopPropagation = (event) => event.stopPropagation();

  saveStatus = (field, value, afterSave) => {
    const storageKey = this.getStorageKey();
    if (!storageKey || storageKey !== this.state.storageKey) return;
    if (saveCaseReviewStatus(storageKey, field, value)) {
      this.setState({ status: readCaseReviewStatus(storageKey) }, afterSave);
    } else {
      message.warning(this.props.t("containers.list-view.case-status.save-failed"));
    }
  };

  handleSignedOutChange = (event) => {
    event.stopPropagation();
    this.saveStatus("signedOut", event.target.checked);
  };

  handleMarkUnread = (event) => {
    event.stopPropagation();
    // The button disappears on success; keep keyboard focus on this card.
    const returnFocus = event.detail === 0 ? () => this.checkboxRef.current?.focus() : undefined;
    this.saveStatus("viewed", false, returnFocus);
  };

  render() {
    const { record, t, i18n, tReady, title, extra, children, className = "", signOutEnabled = true, ...cardProps } = this.props;
    const { storageKey, status } = this.state;
    const signedOutLabel = t("containers.list-view.case-status.signed-out");
    const unreadLabel = t("containers.list-view.case-status.mark-unread");
    return (
      <Card
        {...cardProps}
        className={[className, status.viewed && "case-report-card-viewed"].filter(Boolean).join(" ")}
        title={
          <div className="case-report-heading">
            {signOutEnabled ? (
              <Tooltip title={signedOutLabel} mouseEnterDelay={0.05} trigger={["hover", "focus"]}>
                <span className="case-report-status" onClick={this.stopPropagation} onKeyDown={this.stopPropagation}>
                  <Checkbox
                    ref={this.checkboxRef}
                    aria-label={signedOutLabel}
                    checked={status.signedOut}
                    disabled={!storageKey}
                    onChange={this.handleSignedOutChange}
                  />
                </span>
              </Tooltip>
            ) : null}
            {title}
          </div>
        }
        extra={status.viewed ? (
          <Space size={4}>
            {extra}
            <Tooltip title={unreadLabel} mouseEnterDelay={0.05} trigger={["hover", "focus"]}>
              <Button
                type="text"
                size="small"
                icon={<MailOutlined />}
                aria-label={unreadLabel}
                onClick={this.handleMarkUnread}
                onKeyDown={this.stopPropagation}
              />
            </Tooltip>
          </Space>
        ) : extra}
      >
        {children}
      </Card>
    );
  }
}

export default withTranslation("common")(CaseReportCard);
